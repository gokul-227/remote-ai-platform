/* Docs, Sheets and Slides. Content is saved to the API with the version it was edited from (a 409
   means someone else saved first), every save is a restorable version, and files are imported and
   exported in the browser: nothing is converted on a server. The editors are in ./office. */
import { installLinkHeader } from "./office_collab";

installLinkHeader();

export { Office } from "./office/Start";
export { reviewText } from "./office/docs_io";
export { officeRange, sheetOperation, validateSheet } from "./sheet_ops";
