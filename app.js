const $error = (message, detail) => {
  const alert = document.querySelector("#errorAlert");
  const text = [message, detail ? (detail.message || String(detail)) : ""].filter(Boolean).join(": ")
    .replace(/https?:\/\/[^\s]+/gi, "[URL omitted]")
    .replace(/((?:token|access_token|code)\s*[=:]\s*)[^\s&,]+/gi, "$1[redacted]");
  document.querySelector("#errorMessage").textContent = text;
  alert.hidden = false;
};

const setStatus = (text) => {
  document.querySelector("#status").textContent = String(text)
    .replace(/((?:token|access_token|code)\s*[=:]\s*)[^\s&,]+/gi, "$1[redacted]");
  document.querySelector("#status").style.whiteSpace = "pre-line";
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

let core;
let config;
let portal;
let credential;
let portalLayers = [];
let selectedPointLayer;
let selectedPolygonLayer;
let syntheticGraphics;
let submitting = false;
let signing = false;
let configured = false;
let partialResource = null;

function updateControls() {
  const busy = submitting || signing;
  document.querySelector("#authButton").disabled = !configured || busy;
  document.querySelector("#pointSelect").disabled = !credential || busy;
  document.querySelector("#polygonSelect").disabled = !credential || busy;
  document.querySelector("#loadSynthetic").disabled = busy;
  document.querySelector("#submitButton").disabled = !configured || !credential || busy ||
    !(syntheticGraphics || (selectedPointLayer && selectedPolygonLayer));
}

function trustedUrl(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} must be an absolute HTTPS URL.`); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error(`${label} must be HTTPS without credentials, query, or fragment.`);
  }
  if (!Array.isArray(config.trustedOrigins) || !config.trustedOrigins.includes(url.origin)) {
    throw new Error(`${label} origin is not in config.trustedOrigins.`);
  }
  return url.href.replace(/\/$/, "");
}

async function loadConfig() {
  try {
    const module = await import("./config.js");
    config = { ...module.config };
  } catch (error) {
    config = {};
  }
  config = config && typeof config === "object" ? config : {};
  const missing = ["portalUrl", "clientId", "webToolUrl"].filter((key) =>
    typeof config[key] !== "string" || !config[key].trim() || /YOUR_|REPLACE_|placeholder|changeme|<|>/i.test(config[key]));
  if (!Array.isArray(config.trustedOrigins) || !config.trustedOrigins.length ||
      config.trustedOrigins.some((value) => {
        try {
          const origin = new URL(value);
          return origin.protocol !== "https:" || origin.origin !== value || !!origin.username || !!origin.password;
        } catch { return true; }
      })) missing.push("trustedOrigins (exact HTTPS origins)");
  if (!missing.length) {
    try {
      config.portalUrl = trustedUrl(config.portalUrl, "portalUrl");
      config.webToolUrl = trustedUrl(config.webToolUrl, "webToolUrl");
    } catch (error) {
      missing.push(error.message);
    }
  }
  if (missing.length) {
    document.querySelector("#configNotice").hidden = false;
    document.querySelector("#configMessage").textContent =
      `Invalid or missing configuration: ${missing.join(", ")}. config.js must export config with an explicit trustedOrigins array of exact HTTPS origins.`;
  }
  return missing;
}

async function init() {
  const missing = await loadConfig();
  configured = missing.length === 0;
  if (!location.pathname.endsWith("/") && !location.pathname.endsWith("/index.html")) {
    throw new Error("Open this app at its directory URL or index.html.");
  }
  if (location.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    throw new Error("The app requires HTTPS, except on localhost.");
  }
  if (!window.$arcgis) throw new Error("ArcGIS SDK CDN failed to load; check your network connection.");

  const [
    Map,
    FeatureLayer,
    GraphicsLayer,
    Graphic,
    Point,
    Polygon,
    OAuthInfo,
    identityManager,
    Portal,
    PortalQueryParams,
    request,
    geoprocessor,
    FeatureSet
  ] = await window.$arcgis.import([
    "@arcgis/core/Map.js",
    "@arcgis/core/layers/FeatureLayer.js",
    "@arcgis/core/layers/GraphicsLayer.js",
    "@arcgis/core/Graphic.js",
    "@arcgis/core/geometry/Point.js",
    "@arcgis/core/geometry/Polygon.js",
    "@arcgis/core/identity/OAuthInfo.js",
    "@arcgis/core/identity/IdentityManager.js",
    "@arcgis/core/portal/Portal.js",
    "@arcgis/core/portal/PortalQueryParams.js",
    "@arcgis/core/request.js",
    "@arcgis/core/rest/geoprocessor.js",
    "@arcgis/core/rest/support/FeatureSet.js"
  ]);

  core = { Map, FeatureLayer, GraphicsLayer, Graphic, Point, Polygon, Portal, request, submitJob: geoprocessor.submitJob, FeatureSet };

  if (configured) {
    const oauthInfo = new OAuthInfo({
      appId: config.clientId,
      portalUrl: config.portalUrl,
      popup: false,
      flowType: "authorization-code",
      preserveUrlHash: false
    });
    identityManager.registerOAuthInfos([oauthInfo]);
  }

  const mapElement = document.createElement("arcgis-map");
  mapElement.id = "map";
  mapElement.setAttribute("basemap", "streets-vector");
  mapElement.setAttribute("center", "-98,39");
  mapElement.setAttribute("zoom", "3");
  mapElement.innerHTML = '<arcgis-home slot="top-left"></arcgis-home><arcgis-legend slot="bottom-left"></arcgis-legend>';
  document.querySelector("#mapContainer").append(mapElement);
  await customElements.whenDefined("arcgis-map");
  if (configured) portal = new Portal({ url: config.portalUrl, authMode: "immediate" });
  bindEvents(identityManager);
  updateControls();
  if (configured) {
    signing = true;
    updateControls();
    try {
      await checkSignIn(identityManager);
    } catch (error) {
      $error("Could not load signed-in portal content", error);
    } finally {
      signing = false;
      updateControls();
    }
  } else {
    setStatus("Configure the app before signing in.");
  }
}

async function checkSignIn(identityManager) {
  const resource = `${config.portalUrl}/sharing`;
  try {
    credential = await identityManager.checkSignInStatus(resource);
  } catch {
    credential = null;
    document.querySelector("#authButton").textContent = "Sign in";
    setStatus("Sign in to discover layers or run the web tool.");
    return;
  }
  document.querySelector("#authButton").textContent = "Sign out";
  setStatus("Signed in; loading portal content...");
  await onSignedIn();
}

function bindEvents(identityManager) {
  document.querySelector("#authButton").addEventListener("click", async () => {
    if (!configured || signing || submitting) return;
    if (credential) {
      identityManager.destroyCredentials();
      credential = null;
      document.querySelector("#authButton").textContent = "Sign in";
      document.querySelector("#userName").value = "";
      selectedPointLayer = null;
      selectedPolygonLayer = null;
      syntheticGraphics = null;
      portalLayers = [];
      clearLayerOptions();
      document.querySelector("#map").map.removeAll();
      document.querySelector("#resultLink").textContent = "";
      document.querySelector("#errorAlert").hidden = true;
      portal = new core.Portal({ url: config.portalUrl, authMode: "immediate" });
      updateControls();
      setStatus("Signed out.");
      return;
    }
    signing = true;
    updateControls();
    try {
      await identityManager.getCredential(`${config.portalUrl}/sharing`);
      await checkSignIn(identityManager);
    } catch (error) {
      $error(credential ? "Signed in, but could not load portal content" : "Sign-in failed", error);
    } finally {
      signing = false;
      updateControls();
    }
  });

  document.querySelector("#pointSelect").addEventListener("calciteSelectChange", () => refreshSelections());
  document.querySelector("#polygonSelect").addEventListener("calciteSelectChange", () => refreshSelections());
  document.querySelector("#loadSynthetic").addEventListener("click", loadSyntheticFixture);
  document.querySelector("#submitButton").addEventListener("click", submit);
}

async function onSignedIn() {
  document.querySelector("#userName").value = credential?.userId || "";
  await portal.load();
  const userName = credential?.userId || portal.user?.username;
  document.querySelector("#userName").value = userName || "(signed in)";
  setStatus("Signed in. Discovering accessible feature services...");
  await discoverLayers();
}

async function discoverLayers() {
  clearLayerOptions();
  const PortalQueryParams = await window.$arcgis.import("@arcgis/core/portal/PortalQueryParams.js");
  const params = new PortalQueryParams({
    query: 'type:"Feature Service" AND tags:"synthetic-template-test"',
    num: 100,
    sortField: "modified",
    sortOrder: "desc"
  });
  const result = await portal.queryItems(params);
  portalLayers = [];

  for (const item of result.results) {
    if (!item.url) continue;
    try {
      const serviceUrl = trustedUrl(item.url, "Feature service");
      if (!/\/FeatureServer$/i.test(new URL(serviceUrl).pathname)) throw new Error("Expected a FeatureServer URL.");
      const response = await core.request(serviceUrl, { query: { f: "json" }, authMode: "no-prompt" });
      const service = response.data;
      for (const layerInfo of service.layers || []) {
        if (!Number.isInteger(layerInfo.id) || layerInfo.id < 0) throw new Error("Invalid layer ID.");
        const layerUrl = trustedUrl(`${serviceUrl}/${layerInfo.id}`, "Feature layer");
        const metadata = await core.request(layerUrl, { query: { f: "json" }, authMode: "no-prompt" });
        const geometryType = metadata.data.geometryType;
        if (!["esriGeometryPoint", "esriGeometryPolygon"].includes(geometryType)) continue;
        portalLayers.push({
          id: `${item.id}/${layerInfo.id}`,
          title: `${item.title} — ${layerInfo.name || `Layer ${layerInfo.id}`}`,
          url: layerUrl,
          geometryType,
          item
        });
      }
    } catch (error) {
      $error(`Could not inspect feature service ${item.title}`, error);
    }
  }

  const pointSelect = document.querySelector("#pointSelect");
  const polygonSelect = document.querySelector("#polygonSelect");
  for (const layer of portalLayers) {
    const point = layer.geometryType === "esriGeometryPoint";
    const option = document.createElement("calcite-option");
    option.value = layer.id;
    option.textContent = layer.title;
    (point ? pointSelect : polygonSelect).append(option);
  }
  setStatus(`Discovery complete: ${portalLayers.filter(l => l.geometryType === "esriGeometryPoint").length} point and ${portalLayers.filter(l => l.geometryType === "esriGeometryPolygon").length} polygon layers.`);
}

function clearLayerOptions() {
  for (const id of ["#pointSelect", "#polygonSelect"]) {
    const select = document.querySelector(id);
    [...select.querySelectorAll("calcite-option")].forEach((option, index) => {
      if (index > 0) option.remove();
    });
    select.value = "";
  }
  const mapElement = document.querySelector("#map");
  if (mapElement?.map) {
    mapElement.map.layers.toArray().forEach((layer) => {
      if (layer.id.startsWith("portal-input-")) mapElement.map.remove(layer);
    });
  }
}

async function refreshSelections() {
  const pointId = document.querySelector("#pointSelect").value;
  const polygonId = document.querySelector("#polygonSelect").value;
  selectedPointLayer = portalLayers.find((layer) => layer.id === pointId) || null;
  selectedPolygonLayer = portalLayers.find((layer) => layer.id === polygonId) || null;

  const mapElement = document.querySelector("#map");
  syntheticGraphics = null;
  mapElement.map.layers.toArray().forEach((layer) => {
    if (layer.id.startsWith("portal-input-") || layer.id === "synthetic") mapElement.map.remove(layer);
  });
  for (const entry of [selectedPointLayer, selectedPolygonLayer]) {
    if (!entry) continue;
    const layer = new core.FeatureLayer({
      url: entry.url,
      outFields: ["*"],
      id: `portal-input-${entry.id.replace("/", "-")}`
    });
    mapElement.map.add(layer);
  }
  updateControls();
}

async function loadSyntheticFixture() {
  try {
    const response = await fetch("./fixtures/synthetic_point_count.geojson");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const geojson = await response.json();
    if (geojson.type !== "FeatureCollection" || !Array.isArray(geojson.features)) {
      throw new Error("Synthetic fixture is not a GeoJSON FeatureCollection");
    }
    const pointGraphics = [];
    const polygonGraphics = [];
    for (const feature of geojson.features) {
      if (feature.geometry?.type === "Point") {
        pointGraphics.push(new core.Graphic({
          geometry: new core.Point({ x: feature.geometry.coordinates[0], y: feature.geometry.coordinates[1], spatialReference: { wkid: 4326 } }),
          attributes: feature.properties || {}
        }));
      } else if (feature.geometry?.type === "Polygon") {
        const rings = feature.geometry.coordinates.map((ring, index) => {
          const coordinates = ring.map(([x, y]) => [x, y]);
          const area = coordinates.slice(1).reduce((sum, point, i) =>
            sum + coordinates[i][0] * point[1] - point[0] * coordinates[i][1], 0);
          return (index === 0 ? area > 0 : area < 0) ? coordinates.reverse() : coordinates;
        });
        polygonGraphics.push(new core.Graphic({
          geometry: new core.Polygon({ rings, spatialReference: { wkid: 4326 } }),
          attributes: feature.properties || {}
        }));
      }
    }
    syntheticGraphics = { points: pointGraphics, polygons: polygonGraphics };
    const mapElement = document.querySelector("#map");
    selectedPointLayer = null;
    selectedPolygonLayer = null;
    document.querySelector("#pointSelect").value = "";
    document.querySelector("#polygonSelect").value = "";
    mapElement.map.layers.toArray().forEach((layer) => {
      if (layer.id === "synthetic" || layer.id.startsWith("portal-input-")) mapElement.map.remove(layer);
    });
    for (const graphic of pointGraphics) graphic.symbol = { type: "simple-marker", color: "red", size: 8 };
    for (const graphic of polygonGraphics) graphic.symbol = { type: "simple-fill", color: [0, 100, 200, 0.2], outline: { color: "blue", width: 1 } };
    const layer = new core.GraphicsLayer({ id: "synthetic", graphics: [...pointGraphics, ...polygonGraphics] });
    mapElement.map.add(layer);
    updateControls();
    setStatus(`Synthetic fixture loaded: ${pointGraphics.length} points, ${polygonGraphics.length} polygons.${credential ? " Ready to submit." : " Sign in to submit."}`);
    mapElement.viewOnReady().then(() => mapElement.goTo([...pointGraphics, ...polygonGraphics]))
      .catch((error) => $error("Could not zoom to the synthetic fixture", error));
  } catch (error) {
    $error("Could not load synthetic fixture", error);
  }
}

async function fetchFeatureSet(entry) {
  if (entry) {
    const layer = new core.FeatureLayer({ url: entry.url, outFields: ["*"] });
    await layer.load();
    const query = layer.createQuery();
    query.where = "1=1";
    query.outFields = ["*"];
    query.returnGeometry = true;
    query.start = 0;
    query.num = 2000;
    const result = await layer.queryFeatures(query);
    const count = await layer.queryFeatureCount(layer.createQuery());
    if (result.exceededTransferLimit || count !== result.features.length || count >= 2000) throw new Error("Feature limit reached or result truncated: use a smaller test layer.");
    if (!result.features.length) throw new Error(`No features found in ${entry.title}`);
    if (result.features.some((feature) => !feature.geometry || feature.geometry.type !== layer.geometryType)) {
      throw new Error(`Invalid or missing geometry in ${entry.title}.`);
    }
    const set = new core.FeatureSet({
      features: result.features,
      fields: layer.fields,
      geometryType: layer.geometryType,
      spatialReference: result.spatialReference || layer.spatialReference
    });
    set.exceededTransferLimit = result.exceededTransferLimit;
    return set;
  }
  if (syntheticGraphics) {
    throw new Error("Synthetic fixture must be submitted through the synthetic submit path");
  }
  throw new Error("No point or polygon layer selected");
}

function normalizeResultFeature(feature, fieldNames) {
  let geometryJson;
  let attributes;
  if (feature && typeof feature.toJSON === "function") {
    const json = feature.toJSON();
    geometryJson = json.geometry;
    attributes = json.attributes || {};
  } else if (feature?.geometry && feature?.attributes) {
    geometryJson = typeof feature.geometry.toJSON === "function"
      ? feature.geometry.toJSON()
      : feature.geometry;
    attributes = feature.attributes;
  } else if (feature?.geometry?.rings) {
    geometryJson = typeof feature.geometry.toJSON === "function"
      ? feature.geometry.toJSON()
      : feature.geometry;
    attributes = feature.attributes || {};
  } else {
    throw new Error("result_polygons contains a feature with no valid geometry or attributes.");
  }
  if (!geometryJson || !Array.isArray(geometryJson.rings) || geometryJson.rings.length === 0) {
    throw new Error("result_polygons must contain polygon geometry.");
  }
  const pointCount = attributes.point_count;
  if (!Number.isInteger(pointCount) || pointCount < 0) {
    throw new Error("Every result_polygons feature must have an integer point_count >= 0.");
  }
  return { geometry: geometryJson, attributes: Object.fromEntries(fieldNames.map((name) => [name, attributes[name] ?? null])) };
}

async function validateAndPublish(rawFeatures, spatialReference, fields) {
  if (!Array.isArray(rawFeatures) || rawFeatures.length === 0) {
    throw new Error("result_polygons did not return a FeatureSet feature array.");
  }
  if (rawFeatures.length > 2000) {
    throw new Error("Refusing to publish more than 2,000 result features.");
  }
  if ((spatialReference?.latestWkid || spatialReference?.wkid) !== 4326) {
    throw new Error("Hosted publication currently requires result_polygons in WKID 4326; no coordinates were changed.");
  }
  const fieldDefinitions = (fields || []).map((field) => typeof field.toJSON === "function" ? field.toJSON() : field)
    .filter((field) => !["esriFieldTypeOID", "esriFieldTypeGlobalID", "esriFieldTypeGeometry"].includes(field.type));
  const allowedTypes = ["esriFieldTypeString", "esriFieldTypeInteger", "esriFieldTypeSmallInteger", "esriFieldTypeDouble", "esriFieldTypeSingle", "esriFieldTypeDate"];
  if (!fieldDefinitions.some((field) => field.name === "point_count") ||
      fieldDefinitions.some((field) => !allowedTypes.includes(field.type) || !field.name || field.name.toUpperCase() === "OBJECTID")) {
    throw new Error("Result fields are missing point_count or contain unsupported field types/names.");
  }
  const normalized = rawFeatures.map((feature) => normalizeResultFeature(feature, fieldDefinitions.map((field) => field.name)));

  const owner = credential?.userId || portal.user?.username;
  if (!owner) throw new Error("Unable to determine the signed-in content owner.");
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  const serviceName = `Template_Point_Count_${stamp}`;
  const portalRoot = config.portalUrl;
  const createUrl = `${portalRoot}/sharing/rest/content/users/${encodeURIComponent(owner)}/createService`;
  const createParameters = {
    name: serviceName,
    serviceDescription: "Synthetic point-in-polygon test result",
    hasStaticData: false,
    maxRecordCount: 2000,
    supportedQueryFormats: "JSON",
    capabilities: "Create,Delete,Query,Update,Editing",
    description: "Synthetic result; created by the ArcGIS template workflow test",
    copyrightText: "",
    spatialReference: { wkid: 4326 },
    initialExtent: { xmin: -180, ymin: -90, xmax: 180, ymax: 90, spatialReference: { wkid: 4326 } },
    fullExtent: { xmin: -180, ymin: -90, xmax: 180, ymax: 90, spatialReference: { wkid: 4326 } }
  };
  setStatus(`GP succeeded. Creating private hosted feature service ${serviceName}...`);
  partialResource = { name: serviceName, itemId: "", serviceUrl: "" };
  const createResponse = await core.request(createUrl, {
    method: "post",
    responseType: "json",
    query: {
      f: "json",
      createParameters: JSON.stringify(createParameters),
      outputType: "featureService",
      tags: "synthetic-template-test",
      title: `Template Point Count ${stamp}`,
      type: "Feature Service"
    }
  });
  const created = createResponse.data;
  const returnedId = created?.itemId || created?.serviceItemId || "";
  partialResource.itemId = /^[a-f0-9]{32}$/i.test(returnedId) ? returnedId : "";
  try { partialResource.serviceUrl = trustedUrl(created?.serviceurl, "Created service"); } catch { /* Do not display or contact an untrusted URL. */ }
  if (!created?.success || !created.serviceurl) {
    throw new Error(created?.error?.message || "Hosted feature service creation failed.");
  }
  if (!partialResource.itemId || !partialResource.serviceUrl) throw new Error("Created resource has an invalid item ID or untrusted service URL.");
  await verifyPrivate(portalRoot, owner, partialResource.itemId);
  const serviceUrl = partialResource.serviceUrl;
  const adminUrl = serviceUrl.replace("/rest/services/", "/rest/admin/services/");
  if (adminUrl === serviceUrl) throw new Error("Unexpected hosted service URL; cannot determine its admin endpoint.");
  const layerDefinition = {
    id: 0,
    name: "Result Polygons",
    type: "Feature Layer",
    geometryType: "esriGeometryPolygon",
    allowGeometryUpdates: true,
    hasM: false,
    hasZ: false,
    spatialReference: { wkid: 4326 },
    objectIdField: "OBJECTID",
    fields: [{ name: "OBJECTID", alias: "OBJECTID", type: "esriFieldTypeOID", nullable: false, editable: false },
      ...fieldDefinitions.map((field) => ({
        name: field.name, alias: field.alias || field.name, type: field.type,
        ...(field.type === "esriFieldTypeString" ? { length: field.length || 255 } : {}),
        nullable: true, editable: true
      }))],
    drawingInfo: {
      renderer: {
        type: "simple",
        symbol: {
          type: "esriSFS",
          style: "esriSFSSolid",
          color: [50, 130, 190, 80],
          outline: { type: "esriSLS", style: "esriSLSSolid", color: [30, 80, 130, 255], width: 1 }
        }
      }
    }
  };
  const addResponse = await core.request(`${adminUrl}/addToDefinition`, {
    method: "post",
    responseType: "json",
    query: {
      f: "json",
      addToDefinition: JSON.stringify({ layers: [layerDefinition] })
    }
  });
  if (!addResponse.data?.success) {
    throw new Error(addResponse.data?.error?.message || "Could not add the result_polygons layer.");
  }

  setStatus("Adding validated polygon features to the private hosted layer...");
  const editResponse = await core.request(`${serviceUrl}/0/applyEdits`, {
    method: "post",
    responseType: "json",
    query: {
      f: "json",
      adds: JSON.stringify(normalized)
    }
  });
  const editData = editResponse.data;
  const addResults = editData?.addResults || [];
  const failures = addResults.filter((result) => !result.success);
  if (failures.length || addResults.length !== normalized.length) {
    throw new Error(failures[0]?.error?.description ||
      `Feature insertion incomplete: ${addResults.length} of ${normalized.length} results.`);
  }

  const resultLayer = new core.FeatureLayer({
    url: `${serviceUrl}/0`,
    title: "GP Result Polygons",
    outFields: ["*"]
  });
  document.querySelector("#map").map.add(resultLayer);
  await resultLayer.load();

  await verifyPrivate(portalRoot, owner, partialResource.itemId);
  const itemUrl = `${portalRoot}/home/item.html?id=${encodeURIComponent(partialResource.itemId)}`;
  document.querySelector("#resultLink").innerHTML =
    `<calcite-link href="${escapeHtml(itemUrl)}" target="_blank" rel="noopener">Open private hosted item</calcite-link>` +
    `<br><calcite-link href="${escapeHtml(serviceUrl)}" target="_blank" rel="noopener">Hosted FeatureServer</calcite-link>`;
  setStatus(`Workflow complete.\nHosted item: ${partialResource.itemId}\nService: ${serviceUrl}\nPublished features: ${normalized.length}`);
  partialResource = null;
  document.querySelector("#map").viewOnReady()
    .then(() => document.querySelector("#map").goTo(resultLayer.fullExtent))
    .catch((error) => $error("Hosted layer created, but map zoom failed", error));
}

async function verifyPrivate(portalRoot, owner, itemId) {
  const itemUrl = `${portalRoot}/sharing/rest/content/items/${encodeURIComponent(itemId)}`;
  const options = { responseType: "json", authMode: "no-prompt", query: { f: "json" } };
  const item = (await core.request(itemUrl, options)).data;
  const groups = (await core.request(`${itemUrl}/groups`, options)).data;
  if (item?.owner?.toLowerCase() !== owner.toLowerCase() || item?.access !== "private" ||
      !["admin", "member", "other"].every((key) => Array.isArray(groups?.[key]) && groups[key].length === 0)) {
    throw new Error("Cannot verify owner-only access and absence of accessible group shares. Inspect sharing manually.");
  }
}

async function submit() {
  if (submitting) return;
  if (!configured) {
    $error("Configuration required", "Configure the portal, OAuth client, web tool, and trusted origins.");
    return;
  }
  if (!credential) {
    $error("Sign-in required", "The GP service and hosted publishing operations require a signed-in user.");
    return;
  }
  if (!config.webToolUrl || /^(YOUR_|REPLACE_|placeholder|changeme)/i.test(config.webToolUrl)) {
    $error("Missing web tool", "Set webToolUrl to an asynchronous GP task in config.js.");
    return;
  }
  submitting = true;
  updateControls();
  document.querySelector("#progress").hidden = false;
  document.querySelector("#resultLink").textContent = "";
  document.querySelector("#errorAlert").hidden = true;

  try {
    let inputPoints;
    let inputPolygons;
    if (syntheticGraphics && (!selectedPointLayer || !selectedPolygonLayer)) {
      inputPoints = new core.FeatureSet({
        features: syntheticGraphics.points,
        geometryType: "point",
        fields: [{ name: "point_id", type: "string", alias: "point_id", length: 100 }, { name: "kind", type: "string", alias: "kind", length: 20 }],
        spatialReference: { wkid: 4326 }
      });
      inputPolygons = new core.FeatureSet({
        features: syntheticGraphics.polygons,
        geometryType: "polygon",
        fields: [{ name: "polygon_id", type: "string", alias: "polygon_id", length: 100 }, { name: "kind", type: "string", alias: "kind", length: 20 }, { name: "expected_point_count", type: "integer", alias: "expected_point_count" }],
        spatialReference: { wkid: 4326 }
      });
    } else {
      if (!selectedPointLayer || !selectedPolygonLayer) throw new Error("Choose both a point and polygon feature layer.");
      inputPoints = await fetchFeatureSet(selectedPointLayer);
      inputPolygons = await fetchFeatureSet(selectedPolygonLayer);
    }
    if (!inputPoints.spatialReference || !inputPolygons.spatialReference ||
        !inputPoints.spatialReference.equals(inputPolygons.spatialReference)) {
      throw new Error("Both input layers must have the same known spatial reference.");
    }

    setStatus("Submitting asynchronous GP job...");
    const jobInfo = await core.submitJob(config.webToolUrl, {
      input_points: inputPoints,
      input_polygons: inputPolygons
    });
    setStatus(`Job submitted: ${jobInfo.jobId}\nStatus: ${jobInfo.jobStatus || "submitted"}`);
    const completed = await jobInfo.waitForJobCompletion({
      interval: 1500,
      statusCallback: (info) => {
        const progress = info.progress?.message?.replace(/https?:\/\/[^\s]+/gi, "[URL omitted]");
        setStatus(`Job: ${jobInfo.jobId}\nStatus: ${info.jobStatus}${progress ? "\n" + progress : ""}`);
      }
    });
    if (completed.jobStatus !== "job-succeeded") throw new Error(`GP job ended with ${completed.jobStatus}`);
    const resultValue = await jobInfo.fetchResultData("result_polygons");
    const resultSet = resultValue?.value;
    if (resultSet?.exceededTransferLimit) throw new Error("GP result was truncated; no hosted service was created.");
    const rawFeatures = resultSet?.features;
    if (!rawFeatures?.length) throw new Error("GP result result_polygons contained no polygon features.");
    await validateAndPublish(rawFeatures, resultSet.spatialReference, resultSet.fields);
  } catch (error) {
    $error("Workflow failed", error);
    if (partialResource) {
      const warning = `A partial hosted resource may exist. Name: ${partialResource.name}\nItem ID: ${partialResource.itemId || "unknown"}\nService: ${partialResource.serviceUrl || "unknown or untrusted"}\nSharing is not confirmed. Inspect it in the portal before retrying; nothing was deleted.`;
      setStatus(warning);
      const entry = document.createElement("p");
      entry.style.whiteSpace = "pre-line";
      entry.textContent = warning;
      document.querySelector("#partialResources").append(entry);
      partialResource = null;
    }
  } finally {
    submitting = false;
    updateControls();
    document.querySelector("#progress").hidden = true;
  }
}

init().catch((error) => {
  setStatus("App initialization failed.");
  $error("Unable to start the app", error);
});
