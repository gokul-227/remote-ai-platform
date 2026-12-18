/*
 * Files: one place for every file the member can reach.
 * Live: /files (views, folders, upload, versions, shares, trash) and /documents (native Docs, Sheets and
 * Slides), shown together. Bytes are only ever fetched through short-lived signed URLs from the API.
 */
export { Files } from "./files/FilesApp";
export { FileTagsEditor, SharedFile } from "./files/dialogs";
