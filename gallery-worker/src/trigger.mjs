import { app } from "@azure/functions";
import { BlobServiceClient } from "@azure/storage-blob";
import { publishBlob, publishConfig } from "./publish.mjs";

// One trigger per upload folder: production/ publishes to the live branch, preview/ to the test branch.
for (const [functionName, environment] of [["publishGalleryImage", "production"], ["publishPreviewGalleryImage", "preview"]]) {
  app.storageBlob(functionName, {
    path: `gallery-uploads/${environment}/{name}`,
    connection: "GALLERY_STORAGE_CONNECTION_STRING",
    handler: async (_content, context) => {
      const name = context.triggerMetadata.name;
      if (typeof name !== "string" || name.includes("/")) throw new Error("Invalid blob trigger filename.");
      const connection = process.env.GALLERY_STORAGE_CONNECTION_STRING;
      if (!connection) throw new Error("Missing gallery storage connection string.");
      const blob = BlobServiceClient.fromConnectionString(connection)
        .getContainerClient("gallery-uploads").getBlockBlobClient(`${environment}/${name}`);
      try {
        await publishBlob(blob, publishConfig(environment), context);
      } catch (error) {
        // Let Functions retry; never delete an image that has not been published.
        context.error(`Gallery publication failed for ${environment}/${name}.`, error);
        throw error;
      }
    },
  });
}
