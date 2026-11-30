export interface PutFileInput {
  /** Object key, e.g. "photos/photo_123.jpg". Generated server-side. */
  key: string;
  body: Buffer;
  contentType: string;
}

export interface FileStorage {
  /** Stores the file and returns the public URL it can be fetched from. */
  put(input: PutFileInput): Promise<{ url: string }>;
  delete(key: string): Promise<void>;
}
