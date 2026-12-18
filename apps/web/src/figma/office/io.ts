/* A file chosen on the start screen is opened by the editor of the new document. */
const waiting = new Map<string, File>();
export const holdImport = (id: string, file: File) => void waiting.set(id, file);
export function takeImport(id: string): File | undefined {
  const file = waiting.get(id);
  waiting.delete(id);
  return file;
}
