import { app } from "@azure/functions";
import { BlobServiceClient } from "@azure/storage-blob";
import { publishBlob } from "./publish.mjs";

app.storageBlob("publishGalleryImage", {
  path: "gallery-uploads/{name}",
  connection: "GALLERY_STORAGE_CONNECTION_STRING",
  handler: async (_content, context) => {
    const name = context.triggerMetadata.name;
    if (typeof name !== "string") throw new Error("Missing blob trigger filename.");
    const connection = process.env.GALLERY_STORAGE_CONNECTION_STRING;
    if (!connection) throw new Error("Missing gallery storage connection string.");
    const blob = BlobServiceClient.fromConnectionString(connection)
      .getContainerClient("gallery-uploads").getBlockBlobClient(name);
    try {
      await publishBlob(blob, {
        repository: process.env.GALLERY_GITHUB_REPOSITORY,
        branch: process.env.GALLERY_GITHUB_BRANCH,
        token: process.env.GALLERY_GITHUB_TOKEN,
      }, context);
    } catch (error) {
      // Let Functions retry; never delete an image that has not been published.
      context.error(`Gallery publication failed for ${name}.`, error);
      throw error;
    }
  },
});
