import React from "react";
import { CropControls } from "./button/crop.jsx";
import useLanguage from "../hooks/useLanguage.jsx";

// Renders the video preview and all crop-specific controls.
export default function CropEditor({
  stageRef,
  videoRef,
  sourceUrl,
  mediaType = "video",
  isCropSelecting,
  previewBounds,
  previewViewportStyle,
  previewVideoStyle,
  isPreviewAudioOnly,
  currentCropBoxStyle,
  draftCropBoxStyle,
  hasCrop,
  cropDraft,
  isCropPreviewLocked,
  isPreviewReady,
  isPreviewPlaying,
  previewPlaybackRate,
  previewCurrentTime,
  duration,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onTimeUpdate,
  onSeeked,
  onPlay,
  onPause,
  onEnded,
  onLoadStart,
  onLoadedMetadata,
  onLoadedData,
  onCanPlay,
  onCanPlayThrough,
  onProgress,
  onWaiting,
  onError,
  onTogglePlayback,
  onToggleSpeed,
  cropControlsProps,
  showCropControls = true
}) {
  const { t } = useLanguage();

  return (
    <>
      <div
        ref={stageRef}
        className={`preview-stage${isCropSelecting || (!isCropPreviewLocked && hasCrop) ? " preview-stage--crop-mode" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        {sourceUrl ? (
          <>
            <div
              className={`preview-video-viewport${isCropPreviewLocked && hasCrop ? " preview-video-viewport--cropped" : ""}`}
              style={previewViewportStyle}
            >
              {mediaType === "image" ? (
                <img key={sourceUrl} className="preview-video preview-image" src={sourceUrl} alt={t("imageFile")} style={previewVideoStyle} />
              ) : mediaType === "audio" ? (
                <div className="preview-audio-card">
                  <span className="preview-audio-icon" aria-hidden="true">♫</span>
                  <strong>{t("audioFile")}</strong>
                  <audio
                    key={sourceUrl}
                    ref={videoRef}
                    className="preview-audio"
                    crossOrigin="anonymous"
                    src={sourceUrl}
                    controls
                    onTimeUpdate={onTimeUpdate}
                    onSeeked={onSeeked}
                    onPlay={onPlay}
                    onPause={onPause}
                    onEnded={onEnded}
                    onLoadStart={onLoadStart}
                    onLoadedMetadata={onLoadedMetadata}
                    onLoadedData={onLoadedData}
                    onCanPlay={onCanPlay}
                    onCanPlayThrough={onCanPlayThrough}
                    onProgress={onProgress}
                    onWaiting={onWaiting}
                    onError={onError}
                  />
                </div>
              ) : (
                <video
                  key={sourceUrl}
                  ref={videoRef}
                  className={`preview-video${isPreviewAudioOnly ? " preview-video--audio-only" : ""}`}
                  crossOrigin="anonymous"
                  src={sourceUrl}
                  style={previewVideoStyle}
                  playsInline
                  onTimeUpdate={onTimeUpdate}
                  onSeeked={onSeeked}
                  onPlay={onPlay}
                  onPause={onPause}
                  onEnded={onEnded}
                  onLoadStart={onLoadStart}
                  onLoadedMetadata={onLoadedMetadata}
                  onLoadedData={onLoadedData}
                  onCanPlay={onCanPlay}
                  onCanPlayThrough={onCanPlayThrough}
                  onProgress={onProgress}
                  onWaiting={onWaiting}
                  onError={onError}
                />
              )}
            </div>
            {previewBounds && (!isCropPreviewLocked || isCropSelecting) ? (
              <div
                className={`preview-crop-overlay${isCropSelecting || (!isCropPreviewLocked && hasCrop) ? " preview-crop-overlay--interactive" : ""}`}
                style={{
                  left: `${previewBounds.left}px`,
                  top: `${previewBounds.top}px`,
                  width: `${previewBounds.width}px`,
                  height: `${previewBounds.height}px`
                }}
              >
                {hasCrop && !cropDraft && currentCropBoxStyle ? (
                  <div className="preview-crop-selection" style={currentCropBoxStyle}>
                    <span className="preview-crop-resize preview-crop-resize--left" data-crop-resize="left" />
                    <span className="preview-crop-resize preview-crop-resize--right" data-crop-resize="right" />
                    <span className="preview-crop-resize preview-crop-resize--top" data-crop-resize="top" />
                    <span className="preview-crop-resize preview-crop-resize--bottom" data-crop-resize="bottom" />
                    <span className="preview-crop-selection__label">{t("currentCrop")}</span>
                  </div>
                ) : null}
                {cropDraft && draftCropBoxStyle ? (
                  <div className="preview-crop-selection preview-crop-selection--draft" style={draftCropBoxStyle}>
                    <span className="preview-crop-resize preview-crop-resize--left" data-crop-resize="left" />
                    <span className="preview-crop-resize preview-crop-resize--right" data-crop-resize="right" />
                    <span className="preview-crop-resize preview-crop-resize--top" data-crop-resize="top" />
                    <span className="preview-crop-resize preview-crop-resize--bottom" data-crop-resize="bottom" />
                    <span className="preview-crop-selection__label">{t("cropSelecting")}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : (
          <div className="preview-empty">{t("previewEmpty")}</div>
        )}
      </div>

      {sourceUrl && mediaType !== "image" ? (
        <div className="preview-transport">
          <button type="button" className="secondary-button" onClick={onTogglePlayback} disabled={!isPreviewReady}>
            {isPreviewPlaying ? t("stop") : t("play")}
          </button>
          <button
            type="button"
            className={previewPlaybackRate === 1 ? "ghost-button" : "secondary-button"}
            onClick={onToggleSpeed}
            disabled={!isPreviewReady}
          >
            {previewPlaybackRate === 1 ? t("slow") : t("normal")}
          </button>
          <span className="preview-transport__time">{previewCurrentTime} / {duration}</span>
        </div>
      ) : null}

      {showCropControls ? <CropControls {...cropControlsProps} /> : null}
    </>
  );
}
