package com.fp

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.Log
import com.facebook.react.bridge.*
import java.io.File
import java.io.FileOutputStream

class PDFConverterModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "PDFConverter"

    /**
     * Convert a single PDF page to JPEG image
     */
    @ReactMethod
    fun convertPdfPageToImage(
        pdfPath: String,
        pageNumber: Int,
        outputPath: String,
        quality: Int,
        promise: Promise
    ) {
        try {
            Log.d("PDFConverter", "Converting PDF page: $pageNumber from $pdfPath to $outputPath")

            val pdfFile = File(pdfPath)
            if (!pdfFile.exists()) {
                promise.reject("FILE_NOT_FOUND", "PDF file not found: $pdfPath")
                return
            }

            // Open the PDF file
            val pfd = ParcelFileDescriptor.open(pdfFile, ParcelFileDescriptor.MODE_READ_ONLY)
            val pdfRenderer = PdfRenderer(pfd)

            // Check if page exists
            if (pageNumber < 1 || pageNumber > pdfRenderer.pageCount) {
                pdfRenderer.close()
                pfd.close()
                promise.reject("INVALID_PAGE", "Page $pageNumber does not exist in PDF")
                return
            }

            // Render the page
            val page = pdfRenderer.openPage(pageNumber - 1) // Convert to 0-indexed
            val bitmap = Bitmap.createBitmap(page.width, page.height, Bitmap.Config.ARGB_8888)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            page.close()

            // Save the bitmap as JPEG
            val outputFile = File(outputPath)
            outputFile.parentFile?.mkdirs()
            
            FileOutputStream(outputFile).use { out ->
                bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
            }

            bitmap.recycle()
            pdfRenderer.close()
            pfd.close()

            Log.d("PDFConverter", "Successfully converted page $pageNumber to $outputPath")

            val result = WritableNativeMap()
            result.putBoolean("success", true)
            result.putString("imagePath", outputPath)
            promise.resolve(result)

        } catch (e: Exception) {
            Log.e("PDFConverter", "Error converting PDF page", e)
            promise.reject("CONVERSION_ERROR", e.message ?: "Unknown error")
        }
    }

    /**
     * Get the total number of pages in a PDF
     */
    @ReactMethod
    fun getPageCount(pdfPath: String, promise: Promise) {
        try {
            val pdfFile = File(pdfPath)
            if (!pdfFile.exists()) {
                promise.reject("FILE_NOT_FOUND", "PDF file not found: $pdfPath")
                return
            }

            val pfd = ParcelFileDescriptor.open(pdfFile, ParcelFileDescriptor.MODE_READ_ONLY)
            val pdfRenderer = PdfRenderer(pfd)
            val pageCount = pdfRenderer.pageCount

            pdfRenderer.close()
            pfd.close()

            Log.d("PDFConverter", "PDF has $pageCount pages")
            promise.resolve(pageCount)

        } catch (e: Exception) {
            Log.e("PDFConverter", "Error getting page count", e)
            promise.reject("PAGE_COUNT_ERROR", e.message ?: "Unknown error")
        }
    }

    /**
     * Convert all pages of a PDF to images
     */
    @ReactMethod
    fun convertAllPdfPagesToImages(
        pdfPath: String,
        outputDir: String,
        quality: Int,
        promise: Promise
    ) {
        try {
            Log.d("PDFConverter", "Converting all pages of PDF: $pdfPath to $outputDir")

            val pdfFile = File(pdfPath)
            if (!pdfFile.exists()) {
                promise.reject("FILE_NOT_FOUND", "PDF file not found: $pdfPath")
                return
            }

            val outputDirectory = File(outputDir)
            outputDirectory.mkdirs()

            val pfd = ParcelFileDescriptor.open(pdfFile, ParcelFileDescriptor.MODE_READ_ONLY)
            val pdfRenderer = PdfRenderer(pfd)
            val pageCount = pdfRenderer.pageCount

            val imageUris = WritableNativeArray()

            for (pageIndex in 0 until pageCount) {
                try {
                    val page = pdfRenderer.openPage(pageIndex)
                    val bitmap = Bitmap.createBitmap(page.width, page.height, Bitmap.Config.ARGB_8888)
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    page.close()

                    val outputFile = File(outputDirectory, "page_${pageIndex + 1}.jpg")
                    FileOutputStream(outputFile).use { out ->
                        bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
                    }

                    bitmap.recycle()
                    imageUris.pushString(outputFile.absolutePath)

                    Log.d("PDFConverter", "Converted page ${pageIndex + 1} successfully")
                } catch (pageError: Exception) {
                    Log.w("PDFConverter", "Error converting page ${pageIndex + 1}", pageError)
                }
            }

            pdfRenderer.close()
            pfd.close()

            Log.d("PDFConverter", "Successfully converted $pageCount pages")
            promise.resolve(imageUris)

        } catch (e: Exception) {
            Log.e("PDFConverter", "Error converting all PDF pages", e)
            promise.reject("CONVERSION_ERROR", e.message ?: "Unknown error")
        }
    }
}
