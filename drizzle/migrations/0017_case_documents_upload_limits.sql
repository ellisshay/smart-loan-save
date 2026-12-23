-- Case documents: PDF, JPG, PNG or WEBP only, at most 15MB per file. Enforced by storage itself,
-- so a direct API upload cannot bypass the check in the browser (src/lib/uploadRules.ts).
-- Existing files are not touched. Applies to customer files and bank (tender/...) files alike.
UPDATE storage.buckets
SET file_size_limit = 15728640,
    allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'case-documents';
