# Local OCR assets

The Add Order screenshot fallback runs Tesseract.js in the browser. The image is processed through a temporary object URL and is not uploaded, logged, or stored by this feature. Language data is requested from this site's own `/ocr/` path with HTTP caching disabled; Tesseract.js browser storage caching is disabled with `cacheMethod: "none"`.

## Vietnamese fast trained data

- Source: [`tesseract-ocr/tessdata_fast` at commit `27cfc71a8874cce2483679eea010e391bb38c2ae`](https://github.com/tesseract-ocr/tessdata_fast/tree/27cfc71a8874cce2483679eea010e391bb38c2ae)
- Source file: [`vie.traineddata`](https://github.com/tesseract-ocr/tessdata_fast/blob/27cfc71a8874cce2483679eea010e391bb38c2ae/vie.traineddata)
- Git blob SHA-1: `e54a5912fb634c581c4a45ae9f37cbc021ec7140`
- Source file SHA-256: `79DF64CAF7BCFB2A27DF5042ECB6121E196EADA34DA774956995747636D5BFA1`
- The vendored `.gz` file is a gzip-compressed copy of those source bytes. Its SHA-256 is `69E6CAF5BE2F500C7EE5D9766E5C4E9F132AE53DB8E57CC7ABE7134583DED792`.
- License: Apache-2.0. The matching upstream license is `licenses/LICENSE-tessdata-fast.txt` from the same commit.

## OCR engine

- `tesseract.js` 6.0.1 and `tesseract.js-core` 6.1.2 are pinned in the package manifest and lockfile. Both packages declare Apache-2.0.
- Their notices are included as `licenses/LICENSE-tesseract-js.txt`, `licenses/LICENSE-tesseract-js-core.txt`, `licenses/NOTICE-tesseract-worker.txt`, and `licenses/NOTICE-tesseract-bundle.txt`.

The OCR output is untrusted text for manual review. OCR does not establish that an order was delivered, identify its actual delivery date, verify a final payable amount, or confirm a payment. Recognized values may populate editable draft suggestions; they are never saved without the Admin reviewing the form and confirming submission.
