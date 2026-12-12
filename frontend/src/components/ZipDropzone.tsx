'use client';

import { useState } from 'react';
import { FileArchive, Upload, X } from 'lucide-react';
import { formatBytes } from '@/lib/api';

interface ZipDropzoneProps {
  file: File | null;
  onFileSelect: (file: File | null) => void;
  id?: string;
  label?: string;
}

export function ZipDropzone({
  file,
  onFileSelect,
  id = 'zip-upload',
  label = 'Drop a .zip archive here, or browse',
}: ZipDropzoneProps) {
  const [dragging, setDragging] = useState(false);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && dropped.name.toLowerCase().endsWith('.zip')) {
      onFileSelect(dropped);
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-lg border border-dashed transition-colors ${
        dragging
          ? 'border-slate-900 bg-slate-100'
          : file
          ? 'border-slate-300 bg-slate-50'
          : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50'
      }`}
    >
      {file ? (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white">
              <FileArchive className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-medium text-slate-900">
                {file.name}
              </div>
              <div className="text-[11px] text-slate-500">
                {formatBytes(file.size)} · Ready to scan
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onFileSelect(null)}
            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            aria-label="Remove selected file"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="flex cursor-pointer flex-col items-center justify-center gap-1.5 px-4 py-5 text-center"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm">
            <Upload className="h-4 w-4" />
          </div>
          <span className="text-xs font-medium text-slate-700">{label}</span>
          <span className="text-[11px] text-slate-400">
            Node.js source archive (.zip, max 25 MB)
          </span>
          <input
            id={id}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => onFileSelect(e.target.files?.[0] || null)}
          />
        </label>
      )}
    </div>
  );
}
