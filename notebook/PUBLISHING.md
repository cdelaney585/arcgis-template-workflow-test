# Publishing the point-count notebook as an ArcGIS Online web tool

## What the notebook expects and returns

- Inputs are `input_points` (point Feature set) and `input_polygons` (polygon Feature set).
- The output is `result_polygons` (polygon Feature set), preserving polygon geometries and attributes and adding integer `point_count`.
- Both inputs must declare the same known horizontal coordinate system (`wkid`/`latestWkid` or identical WKT). No on-the-fly reprojection is done. Missing CRS, a CRS mismatch, a wrong geometry type, missing geometry, non-finite coordinates, unclosed/too-short polygon rings, or an ArcGIS geometry validation failure stops the run with an error. Empty feature arrays are accepted. A point on a polygon boundary is excluded; interiors count, and overlapping polygons are evaluated independently.
- FeatureSet means the Esri `GPFeatureRecordSetLayer` JSON feature-set structure?not a GeoJSON FeatureCollection. The REST representation has `geometryType`, `spatialReference`, `fields`, and `features`; each feature has `geometry` and `attributes`. A layer URL is a different supported REST representation, but this notebook intentionally accepts FeatureSet values only.

## Configure and publish

1. In ArcGIS Online, create or upload `point_count_web_tool.ipynb` as a notebook you own. Choose the **Standard** notebook runtime, version 8.0 or later (notebook web-tool publishing requires runtime 8.0+). Open the notebook and save it once; the Parameters and Publish controls appear only for a saved notebook when your account has the required privilege.
2. In the notebook editor's **Parameters** pane, add two required **Input** parameters with data type **Feature set**:
   - Variable name `input_points`; display name `Input points`; describe that point coordinates must use the same known CRS as input polygons.
   - Variable name `input_polygons`; display name `Input polygons`; describe that polygon coordinates must use the same known CRS as input points.
   Do not enable multiple values. Save them. Select the input placeholder cell in this notebook and choose **Insert as variables**. Replace the placeholder definitions so there is exactly one portal-inserted definition of each variable, before the processing cell. The variable names must match exactly.
3. Add a required **Output** parameter named `result_polygons`, data type **Feature set**. Set its description to ?Input polygons with integer point_count of strictly interior input points; boundary points are excluded.? Save it. Select the comment-only output placeholder cell after `result_polygons` is created and click **Insert into notebook** for that output. Keep the exact code ArcGIS Online inserts; do not hand-code an output `print`, `display`, or guessed JSON injection. This portal-generated code is the documented output write path. Leave that cell unexecuted during interactive testing; the inserted code writes output for a published web-tool run.
4. Run all cells through the synthetic checks in the interactive notebook. They use small in-memory fixtures only. Do not run the generated output-injection cell interactively. Confirm tests pass; then save.
5. Click **Publish**. Provide a clear title/description, choose a folder, choose an appropriate maximum usage time, and verify the two inputs and output have the correct names, directions, and Feature set types. Click **Publish** and wait for success. Publishing creates an asynchronous geoprocessing service and a web tool item. Open **View details** to inspect the item. This notebook has not been published by this deliverable.
6. Run a small authorized synthetic request through the published item in a supported client to verify the REST output and boundary behavior before relying on it. Do not use production layers until separately approved.
7. Share the web-tool item only with the organization or specific groups that need access. Notebook web tools cannot be shared publicly. A person running it needs the **Run web tools** privilege, access to the shared item, and any additional privileges required by notebook content.

## Ownership, roles, and credits

- The publishing member must own the notebook and have the **Publish web tools** privilege. ArcGIS Online's current documentation lists Creator, Professional, or Professional Plus user type and Publisher, Facilitator, or Administrator role (or equivalent custom role) for custom web tools; organization configuration and privilege availability still govern the actual account. Ask the administrator to confirm the role/privilege rather than transferring ownership or changing roles as part of this test.
- A published tool is associated with its source notebook. Keep the notebook available and owned/managed appropriately; deleting the notebook also deletes its web tool. Users need the tool shared with them and **Run web tools** privilege.
- Custom web tools published from notebooks consume credits based on run duration and any credits required by analysis tools in the notebook. This notebook performs geometry operations locally with the ArcGIS API and invokes no premium analysis or utility service, but its web-tool runtime can still consume credits. Check the organization's credit budget/status before publishing and monitor small controlled runs. Saving results as hosted layers can add storage credit use.

## Official Esri references

- [Publish a notebook as a web tool (ArcGIS Online)](https://doc.esri.com/en/arcgis-online/latest/create-maps/publish-a-notebook-as-a-web-tool.html) ? parameter setup, portal-generated input/output cells, runtime, ownership, publishing and sharing.
- [Geoprocessing services data types](https://developers.arcgis.com/rest/enterprise-administration/notebook/geoprocessing-services-data-types/) ? `GPFeatureRecordSetLayer` FeatureSet input/output JSON representation.
- [Use custom web tools](https://doc.esri.com/en/arcgis-online/latest/analyze/custom-web-tools-mv.html) ? tool sharing, licensing and credit use.
- [User types, roles, and privileges](https://doc.esri.com/en/arcgis-online/latest/administer/roles.html) ? user type, role and privilege distinctions.
- [ArcGIS API for Python geometry](https://developers.arcgis.com/python/latest/api-reference/arcgis.geometry.html) and [features](https://developers.arcgis.com/python/latest/api-reference/arcgis.features.toc.html) ? Esri geometry and FeatureSet APIs used by the notebook.
