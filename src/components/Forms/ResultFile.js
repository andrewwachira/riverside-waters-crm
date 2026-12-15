"use client";
import { useState } from "react";
import toast from "react-hot-toast";
import { Icon } from "@/components/ui";
import { uploadFiles } from "@/lib/utils/uploadthing";
import { uploadedUrl } from "@/lib/utils/fileUrl";

const MAX_BYTES = 4 * 1024 * 1024; // the limit in api/uploadthing/core.js

/**
 * The laboratory's document for one reading ("raw" or "treated"): uploads as soon as it is chosen, then can
 * be opened or removed. onBusy(true / false) surrounds every upload, so the form can wait for it.
 */
export default function ResultFile({ name, file, onFile, onBusy }) {
  const [uploading, setUploading] = useState(false);

  const choose = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = ""; // the same file can be chosen again after a failure
    if (!chosen) return;
    if (chosen.size > MAX_BYTES) { toast.error("That file is larger than 4 MB. Choose a smaller one."); return; }
    setUploading(true);
    onBusy(true);
    try {
      const [uploaded] = await uploadFiles("imageUploader", { files: [chosen] });
      const url = uploadedUrl(uploaded);
      if (!url) throw new Error("No address came back for the file");
      onFile(url);
      toast.success("File uploaded");
    } catch (error) {
      console.error("Upload failed:", error);
      toast.error("The file was not uploaded. Check your connection and try again.");
    } finally {
      setUploading(false);
      onBusy(false);
    }
  };

  return (
    <div className="mt-3 flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {file ? (
        <>
          <a href={file} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"><Icon name="check" className="h-5 w-5 text-emerald-600" />{name === "raw" ? "Raw" : "Treated"} result uploaded, open it</a>
          <button type="button" onClick={() => onFile(null)} className="!text-sm font-medium text-rose-600 hover:underline dark:text-rose-400">Remove</button>
        </>
      ) : (
        <>
          <label aria-disabled={uploading} className={`inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 font-medium text-white transition focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 ${uploading ? "opacity-60" : "cursor-pointer hover:bg-opacity-90"}`}>
            <Icon name="document" className="h-4 w-4" />{uploading ? "Uploading..." : `Upload ${name} water result`}
            <input type="file" accept="application/pdf,image/*" disabled={uploading} onChange={choose} className="sr-only" />
          </label>
          <span className="text-xs">PDF or photo, up to 4 MB</span>
        </>
      )}
    </div>
  );
}
