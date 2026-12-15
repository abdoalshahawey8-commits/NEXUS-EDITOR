package expo.modules.nexusrenderer

import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaExtractor
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.Segmentation
import com.google.mlkit.vision.segmentation.SegmentationMask
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class NexusRendererModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NexusRenderer")

    AsyncFunction("exportCollage") { options: Map<String, Any?>, promise: Promise ->
      exportCollage(options, promise)
    }

    AsyncFunction("cutoutImage") { options: Map<String, Any?>, promise: Promise ->
      cutoutImage(options, promise)
    }
  }

  private fun context() = appContext.reactContext?.applicationContext
    ?: throw IllegalStateException("Android context unavailable")

  private fun number(value: Any?): Double =
    when (value) {
      is Number -> value.toDouble()
      is String -> value.toDoubleOrNull() ?: 0.0
      else -> 0.0
    }

  private fun string(value: Any?, fallback: String = "") =
    value as? String ?: fallback

  private fun interpolate(frames: List<Map<String, Any?>>?, time: Double, base: Map<String, Any?>): Map<String, Any?> {
    val ordered = frames?.sortedBy { number(it["time"]) } ?: emptyList()
    if (ordered.isEmpty()) return base
    if (time <= number(ordered.first()["time"])) return ordered.first()
    val last = ordered.last()
    if (time >= number(last["time"])) return last
    val nextIndex = ordered.indexOfFirst { number(it["time"]) >= time }
    val previous = ordered[nextIndex - 1]
    val next = ordered[nextIndex]
    val span = number(next["time"]) - number(previous["time"])
    val linear = if (span <= 0.0) 1.0 else (time - number(previous["time"])) / span
    val eased = linear * linear * (3.0 - 2.0 * linear)
    fun blend(key: String, fallback: Double): Double {
      val a = number(previous[key].takeIf { it != null } ?: fallback)
      val b = number(next[key].takeIf { it != null } ?: fallback)
      return a + (b - a) * eased
    }
    return mapOf(
      "x" to blend("x", number(base["x"])),
      "y" to blend("y", number(base["y"])),
      "w" to blend("w", number(base["w"])),
      "h" to blend("h", number(base["h"])),
      "rotation" to blend("rotation", number(base["rotation"])),
      "opacity" to blend("opacity", number(base["opacity"]))
    )
  }

  private fun cameraAt(frames: List<Map<String, Any?>>?, time: Double): Triple<Double, Double, Double> {
    val ordered = frames?.sortedBy { number(it["time"]) } ?: emptyList()
    if (ordered.isEmpty()) return Triple(0.0, 0.0, 1.0)
    if (time <= number(ordered.first()["time"])) return Triple(number(ordered.first()["x"]), number(ordered.first()["y"]), number(ordered.first()["scale"]).let { if (it <= 0.0) 1.0 else it })
    val last = ordered.last()
    if (time >= number(last["time"])) return Triple(number(last["x"]), number(last["y"]), number(last["scale"]).let { if (it <= 0.0) 1.0 else it })
    val nextIndex = ordered.indexOfFirst { number(it["time"]) >= time }
    val previous = ordered[nextIndex - 1]
    val next = ordered[nextIndex]
    val span = number(next["time"]) - number(previous["time"])
    val progress = if (span <= 0.0) 1.0 else (time - number(previous["time"])) / span
    val eased = progress * progress * (3.0 - 2.0 * progress)
    fun blend(key: String, default: Double): Double {
      val a = number(previous[key].takeIf { it != null } ?: default)
      val b = number(next[key].takeIf { it != null } ?: default)
      return a + (b - a) * eased
    }
    val scale = blend("scale", 1.0).let { if (it <= 0.0) 1.0 else it }
    return Triple(blend("x", 0.0), blend("y", 0.0), scale)
  }

  private fun decodeBitmap(uriValue: String): Bitmap? {
    val ctx = context()
    val uri = Uri.parse(uriValue)
    return try {
      if (uri.scheme == "file") {
        BitmapFactory.decodeFile(uri.path)
      } else {
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun parseColor(value: String?): Int {
    return try {
      Color.parseColor(value ?: "#080B12")
    } catch (_: Exception) {
      Color.BLACK
    }
  }

  private fun exportCollage(options: Map<String, Any?>, promise: Promise) {
    try {
      val width = number(options["width"]).toInt().let { if (it < 320) 1280 else it }
      val heightOption = number(options["height"]).toInt()
      val height = if (heightOption < 320) (width * 9 / 16) else heightOption
      val fps = number(options["fps"]).toInt().let { if (it == 60) 60 else 30 }
      val duration = number(options["duration"]).let { if (it <= 0.0) 1.0 else it }
      val outputName = string(options["outputName"], "nexus-export").replace(Regex("[^A-Za-z0-9._-]"), "-")
      val tempFile = File(context().cacheDir, "$outputName.mp4")
      if (tempFile.exists()) tempFile.delete()

      val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
        setInteger(MediaFormat.KEY_BIT_RATE, if (width >= 1920) 8_000_000 else 5_000_000)
        setInteger(MediaFormat.KEY_FRAME_RATE, fps)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
        setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileMain)
      }
      val encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
      encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      val inputSurface = encoder.createInputSurface()
      encoder.start()
      val muxer = MediaMuxer(tempFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      val bufferInfo = MediaCodec.BufferInfo()
      var trackIndex = -1
      var muxerStarted = false
      var sampleTime = 0L

      var audioExtractor: MediaExtractor? = null
      var audioTrackIndex = -1
      val audioUriValue = string(options["audioUri"])
      if (audioUriValue.isNotBlank()) {
        try {
          val extractor = MediaExtractor()
          val uri = Uri.parse(audioUriValue)
          if (uri.scheme == "file") {
            extractor.setDataSource(uri.path!!)
          } else {
            val descriptor = context().contentResolver.openFileDescriptor(uri, "r")
            if (descriptor != null) {
              extractor.setDataSource(descriptor.fileDescriptor)
              descriptor.close()
            } else {
              throw IllegalStateException("Could not open audio input")
            }
          }
          for (index in 0 until extractor.trackCount) {
            val format = extractor.getTrackFormat(index)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: ""
            if (mime.startsWith("audio/")) {
              extractor.selectTrack(index)
              audioTrackIndex = muxer.addTrack(format)
              audioExtractor = extractor
              break
            }
          }
        } catch (_: Throwable) {
          audioExtractor?.release()
          audioExtractor = null
          audioTrackIndex = -1
        }
      }

      val layers = (options["layers"] as? List<*>)?.mapNotNull { it as? Map<String, Any?> }
        ?.sortedBy { number(it["z"]) } ?: emptyList()
      val cameraFrames = (options["cameraKeyframes"] as? List<*>)?.mapNotNull { it as? Map<String, Any?> }
      val totalFrames = (duration * fps).toInt().coerceAtLeast(1)
      val frameDurationNs = 1_000_000_000L / fps

      for (frameIndex in 0 until totalFrames) {
        val time = frameIndex.toDouble() / fps
        val canvas = inputSurface.lockCanvas(null)
        canvas.drawColor(parseColor(string(options["background"], "#080B12")))

        val camera = cameraAt(cameraFrames, time)
        val cameraScale = camera.third
        canvas.save()
        canvas.translate((camera.first / 100.0 * width).toFloat(), (camera.second / 100.0 * height).toFloat())
        canvas.scale(cameraScale.toFloat(), cameraScale.toFloat(), width / 2f, height / 2f)

        for (layer in layers) {
          val visible = layer["visible"] as? Boolean ?: true
          if (!visible) continue
          val base = mapOf(
            "x" to number(layer["x"]), "y" to number(layer["y"]),
            "w" to number(layer["w"]), "h" to number(layer["h"]),
            "rotation" to number(layer["rotation"]), "opacity" to number(layer["opacity"])
          )
          val keyframes = (layer["keyframes"] as? List<*>)?.mapNotNull { it as? Map<String, Any?> }
          val state = interpolate(keyframes, time, base)
          val x = number(state["x"]) / 100.0 * width
          val y = number(state["y"]) / 100.0 * height
          val layerW = number(state["w"]) / 100.0 * width
          val layerH = number(state["h"]) / 100.0 * height
          val rotation = number(state["rotation"])
          val opacity = (number(state["opacity"]).coerceIn(0.0, 1.0) * 255).toInt()

          canvas.save()
          canvas.translate((x + layerW / 2).toFloat(), (y + layerH / 2).toFloat())
          canvas.rotate(rotation.toFloat())
          canvas.translate((-layerW / 2).toFloat(), (-layerH / 2).toFloat())

          val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { alpha = opacity }
          when (string(layer["kind"])) {
            "image" -> {
              val bitmap = decodeBitmap(string(layer["uri"]))
              if (bitmap != null) {
                canvas.drawBitmap(bitmap, null, android.graphics.RectF(0f, 0f, layerW.toFloat(), layerH.toFloat()), paint)
                bitmap.recycle()
              } else {
                paint.color = 0xFF6D7587.toInt()
                canvas.drawRect(0f, 0f, layerW.toFloat(), layerH.toFloat(), paint)
              }
            }
            "video" -> {
              val retriever = MediaMetadataRetriever()
              try {
                val uri = Uri.parse(string(layer["uri"]))
                if (uri.scheme == "file") {
                  retriever.setDataSource(uri.path!!)
                } else {
                  retriever.setDataSource(context(), uri)
                }
                val frame = retriever.getFrameAtTime((time * 1_000_000.0).toLong(), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                if (frame != null) {
                  canvas.drawBitmap(frame, null, android.graphics.RectF(0f, 0f, layerW.toFloat(), layerH.toFloat()), paint)
                  frame.recycle()
                } else {
                  paint.color = 0xFF6D7587.toInt()
                  canvas.drawRect(0f, 0f, layerW.toFloat(), layerH.toFloat(), paint)
                }
              } catch (_: Throwable) {
                paint.color = 0xFF6D7587.toInt()
                canvas.drawRect(0f, 0f, layerW.toFloat(), layerH.toFloat(), paint)
              } finally {
                retriever.release()
              }
            }
            "text" -> {
              paint.color = 0xFF20212A.toInt()
              paint.textAlign = Paint.Align.RIGHT
              paint.textSize = (layerH * 0.42f).toFloat().coerceAtLeast(24f)
              paint.setTypeface(android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.BOLD))
              val text = string(layer["text"], "عنوان")
              canvas.drawText(text, layerW.toFloat() - 8f, (layerH * 0.7).toFloat(), paint)
            }
            "paper" -> {
              paint.color = 0xFFF5EBD8.toInt()
              canvas.drawRect(0f, 0f, layerW.toFloat(), layerH.toFloat(), paint)
              paint.style = Paint.Style.STROKE
              paint.strokeWidth = 3f
              paint.color = 0xFFD4C4A8.toInt()
              canvas.drawRect(5f, 5f, layerW.toFloat() - 5f, layerH.toFloat() - 5f, paint)
            }
            "pin" -> {
              paint.color = 0xFFC94B48.toInt()
              canvas.drawCircle((layerW / 2.0).toFloat(), (layerH / 2.0).toFloat(), (layerW.coerceAtMost(layerH) / 2.0).toFloat(), paint)
            }
            "line" -> {
              paint.color = 0xFFB63E38.toInt()
              paint.strokeWidth = 6f
              canvas.drawLine(0f, (layerH / 2.0).toFloat(), layerW.toFloat(), (layerH / 2.0).toFloat(), paint)
            }
          }
          canvas.restore()
        }
        canvas.restore()
        inputSurface.unlockCanvasAndPost(canvas)

        var outputAvailable = true
        while (outputAvailable) {
          val outIndex = encoder.dequeueOutputBuffer(bufferInfo, 10_000)
          when {
            outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
              if (!muxerStarted) {
                trackIndex = muxer.addTrack(encoder.outputFormat)
                muxer.start()
                muxerStarted = true
              }
            }
            outIndex >= 0 -> {
              val encodedData = encoder.getOutputBuffer(outIndex)
                ?: throw IllegalStateException("Encoder returned an empty output buffer")
              if (bufferInfo.size > 0 && muxerStarted) {
                bufferInfo.presentationTimeUs = sampleTime / 1000
                encodedData.position(bufferInfo.offset)
                encodedData.limit(bufferInfo.offset + bufferInfo.size)
                muxer.writeSampleData(trackIndex, encodedData, bufferInfo)
              }
              encoder.releaseOutputBuffer(outIndex, false)
            }
            outIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> outputAvailable = false
          }
        }
        sampleTime += frameDurationNs
      }

      encoder.signalEndOfInputStream()
      var encoderDone = false
      val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15)
      while (!encoderDone && System.nanoTime() < deadline) {
        val outIndex = encoder.dequeueOutputBuffer(bufferInfo, 10_000)
        when {
          outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> if (!muxerStarted) {
            trackIndex = muxer.addTrack(encoder.outputFormat)
            muxer.start()
            muxerStarted = true
          }
          outIndex >= 0 -> {
            val data = encoder.getOutputBuffer(outIndex)
            if (bufferInfo.size > 0 && muxerStarted && data != null) {
              bufferInfo.presentationTimeUs = sampleTime / 1000
              data.position(bufferInfo.offset)
              data.limit(bufferInfo.offset + bufferInfo.size)
              muxer.writeSampleData(trackIndex, data, bufferInfo)
            }
            encoder.releaseOutputBuffer(outIndex, false)
            if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) encoderDone = true
          }
        }
      }

      if (muxerStarted && audioExtractor != null && audioTrackIndex >= 0) {
        val buffer = java.nio.ByteBuffer.allocate(1024 * 1024)
        val audioInfo = MediaCodec.BufferInfo()
        audioExtractor!!.seekTo(0, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
        while (true) {
          buffer.clear()
          val size = audioExtractor!!.readSampleData(buffer, 0)
          if (size < 0) break
          val presentationTime = audioExtractor!!.sampleTime
          if (presentationTime > duration * 1_000_000.0) break
          audioInfo.set(0, size, presentationTime, audioExtractor!!.sampleFlags)
          buffer.limit(size)
          muxer.writeSampleData(audioTrackIndex, buffer, audioInfo)
          audioExtractor!!.advance()
        }
        audioExtractor!!.release()
        audioExtractor = null
      }

      inputSurface.release()
      encoder.stop()
      encoder.release()
      if (muxerStarted) muxer.stop()
      muxer.release()

      val resultUri = saveToPublicMovies(tempFile, outputName)
      tempFile.delete()
      promise.resolve(mapOf(
        "uri" to resultUri,
        "width" to width,
        "height" to height,
        "duration" to duration
      ))
    } catch (error: Throwable) {
      promise.reject("EXPORT_FAILED", error.message ?: "Android media export failed", error)
    }
  }

  private fun saveToPublicMovies(file: File, name: String): String {
    val context = context()
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, "$name.mp4")
      put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
      put(MediaStore.MediaColumns.RELATIVE_PATH, "Movies/Nexus Editor")
    }
    val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
      ?: return Uri.fromFile(file).toString()
    resolver.openOutputStream(uri)?.use { output ->
      file.inputStream().use { input -> input.copyTo(output) }
    } ?: throw IllegalStateException("Could not open the public video destination")
    return uri.toString()
  }

  private fun cutoutImage(options: Map<String, Any?>, promise: Promise) {
    val uriValue = string(options["uri"])
    val outputName = string(options["outputName"], "nexus-cutout").replace(Regex("[^A-Za-z0-9._-]"), "-")
    val bitmap = decodeBitmap(uriValue)
    if (bitmap == null) {
      promise.reject("CUTOUT_FAILED", "Could not decode the selected image", null)
      return
    }

    val segmenter = Segmentation.getClient(
      SelfieSegmenterOptions.Builder()
        .setDetectorMode(SelfieSegmenterOptions.SINGLE_IMAGE_MODE)
        .enableRawSizeMask()
        .build()
    )
    val latch = CountDownLatch(1)
    segmenter.process(InputImage.fromBitmap(bitmap, 0))
      .addOnSuccessListener { mask ->
        try {
          val result = applySegmentationMask(bitmap, mask)
          val file = File(context().cacheDir, "$outputName.png")
          FileOutputStream(file).use { stream -> result.compress(Bitmap.CompressFormat.PNG, 100, stream) }
          result.recycle()
          promise.resolve(mapOf("uri" to Uri.fromFile(file).toString()))
        } catch (error: Throwable) {
          promise.reject("CUTOUT_FAILED", error.message ?: "Could not create cutout", error)
        } finally {
          latch.countDown()
          segmenter.close()
        }
      }
      .addOnFailureListener { error ->
        segmenter.close()
        latch.countDown()
        promise.reject("CUTOUT_FAILED", error.message ?: "On-device segmentation failed", error)
      }
  }

  private fun applySegmentationMask(source: Bitmap, mask: SegmentationMask): Bitmap {
    val width = mask.width
    val height = mask.height
    val buffer = mask.buffer
    buffer.rewind()
    val result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val srcPixels = IntArray(width * height)
    val scaledSource = Bitmap.createScaledBitmap(source, width, height, true)
    scaledSource.getPixels(srcPixels, 0, width, 0, 0, width, height)
    val resultPixels = IntArray(width * height)
    for (index in resultPixels.indices) {
      val confidence = buffer.float
      val alpha = (confidence * 255f).toInt().coerceIn(0, 255)
      val rgb = srcPixels[index] and 0x00FFFFFF
      resultPixels[index] = (alpha shl 24) or rgb
    }
    result.setPixels(resultPixels, 0, width, 0, 0, width, height)
    scaledSource.recycle()
    return result
  }
}
