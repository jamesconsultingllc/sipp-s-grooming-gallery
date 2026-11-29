# Gallery architecture
- Use the existing Azure authentication and gallery API contracts; frontend role gating never substitutes for server authorization.
- Keep environment selection, validation, category matching, and image URLs in gallery-photos; share the query between public galleries and admin so mutations refresh all views.
- Prepare uploads in gallery-uploads and cap the queue at three concurrent tasks to keep mobile uploads bounded.
- Keep crop controls behind the crop flag and use react-easy-crop for original-pixel coordinates; never modify the original image in the browser.
