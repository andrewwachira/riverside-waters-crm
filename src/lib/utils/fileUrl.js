// Uploaded files (lab results, photos) are kept by UploadThing. It used to give every file an address on
// utfs.io; it now serves them from the app's own address, <app id>.ufs.sh, and some networks can't open
// utfs.io any more. Links are always made with the app's own address. No server dependencies.

const OLD = /^https:\/\/utfs\.io\/f\/([^/?#]+)$/;

/** The file's link on the app's own address (anything else is returned as it is) */
export function fileUrl(url, appId) {
  const key = String(url ?? "").match(OLD)?.[1];
  return key && appId ? `https://${appId}.ufs.sh/f/${key}` : url || null;
}

/** The link for a file just uploaded (UploadThing 6 answers with url and appUrl: https://utfs.io/a/<app id>/<key>) */
export function uploadedUrl(file) {
  const appId = String(file?.appUrl ?? "").match(/\/a\/([^/]+)\//)?.[1];
  return fileUrl(file?.url, appId);
}
