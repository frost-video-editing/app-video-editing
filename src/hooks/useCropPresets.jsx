import { useEffect, useRef, useState } from "react";
import { clamp } from "../lib/videoTimeline.js";
import { normalizeCropInput } from "../lib/crop.js";
import {
  createDraftFromCropPercent,
  finalizeCropSelection,
  getPreviewPoint as getCropPreviewPoint,
  nudgeCrop,
  updateCropDraft
} from "../lib/crop.js";
import useLanguage from "./useLanguage.jsx";

const STORAGE_KEY = "videoEditor.cropPresets";
const PRESET_FILE_FORMAT = "video-editor-crop-presets";
const MAX_PRESETS = 50;

function joinPresetPath(folderPath, fileName) {
  const separator = folderPath.includes("\\") ? "\\" : "/";
  return `${folderPath.replace(/[\\/]$/, "")}${separator}${fileName}`;
}

function createPresetFileName() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `video-editor-crop-presets_${timestamp}.json`;
}

function restoreCropPresets() {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Failed to restore crop presets", error);
    return [];
  }
}

// Owns crop form synchronization and saved crop preset persistence.
export default function useCropPresets({
  crop,
  previewBounds,
  cropFormUnit,
  metadata,
  setCrop,
  setIsCropPreviewLocked,
  pushUndoSnapshot,
  messages,
  showToast,
  editorApi,
  cropPresetsExportPath,
  hasCrop,
  presetName,
  setPresetName
}) {
  const { t } = useLanguage();
  const [cropForm, setCropForm] = useState({ left: 0, top: 0, width: 100, height: 100 });
  const [cropPresets, setCropPresets] = useState(restoreCropPresets);
  const [pendingDelete, setPendingDelete] = useState(null);
  const isExportingPresetsRef = useRef(false);

  useEffect(() => {
    if (!pendingDelete) return undefined;

    const countdownTimer = window.setInterval(() => {
      setPendingDelete((current) => {
        if (!current) return current;
        return { ...current, remaining: Math.max(0, current.remaining - 1) };
      });
    }, 1000);

    const deleteTimer = window.setTimeout(() => {
      setCropPresets((current) => current.filter((preset) => preset.id !== pendingDelete.id));
      messages.setStatusMessage(t("cropPresetDeleted"));
      setPendingDelete(null);
    }, 10000);

    return () => {
      window.clearInterval(countdownTimer);
      window.clearTimeout(deleteTimer);
    };
  }, [pendingDelete?.id]);

  useEffect(() => {
    if (!previewBounds) return;
    const left = Number(crop.left) || 0;
    const top = Number(crop.top) || 0;
    const right = Number(crop.right) || 0;
    const bottom = Number(crop.bottom) || 0;
    const widthPct = Math.max(0, 100 - left - right);
    const heightPct = Math.max(0, 100 - top - bottom);
    if (cropFormUnit === "%") {
      setCropForm({ left: Number(left.toFixed(2)), top: Number(top.toFixed(2)), width: Number(widthPct.toFixed(2)), height: Number(heightPct.toFixed(2)) });
    } else {
      setCropForm({
        left: Math.round((left / 100) * previewBounds.width),
        top: Math.round((top / 100) * previewBounds.height),
        width: Math.round((widthPct / 100) * previewBounds.width),
        height: Math.round((heightPct / 100) * previewBounds.height)
      });
    }
  }, [crop, cropFormUnit, previewBounds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cropPresets));
    } catch (error) {
      console.error("Failed to persist crop presets", error);
    }
  }, [cropPresets]);

  function handleCropFormChange(field, value) {
    const num = Number(value);
    if (!Number.isNaN(num)) setCropForm((current) => ({ ...current, [field]: num }));
  }

  function applyCropFromForm() {
    if (!previewBounds) {
      messages.setErrorMessage(t("previewNotReady"));
      return;
    }

    let leftPct;
    let topPct;
    let widthPct;
    let heightPct;
    if (cropFormUnit === "%") {
      leftPct = clamp(Number(cropForm.left) || 0, 0, 99);
      topPct = clamp(Number(cropForm.top) || 0, 0, 99);
      widthPct = clamp(Number(cropForm.width) || 0, 1, 100 - leftPct);
      heightPct = clamp(Number(cropForm.height) || 0, 1, 100 - topPct);
    } else {
      const leftPx = clamp(Math.round(Number(cropForm.left) || 0), 0, Math.max(0, previewBounds.width - 1));
      const topPx = clamp(Math.round(Number(cropForm.top) || 0), 0, Math.max(0, previewBounds.height - 1));
      const widthPx = clamp(Math.round(Number(cropForm.width) || 0), 1, Math.max(1, previewBounds.width - leftPx));
      const heightPx = clamp(Math.round(Number(cropForm.height) || 0), 1, Math.max(1, previewBounds.height - topPx));
      leftPct = (leftPx / previewBounds.width) * 100;
      topPct = (topPx / previewBounds.height) * 100;
      widthPct = (widthPx / previewBounds.width) * 100;
      heightPct = (heightPx / previewBounds.height) * 100;
    }

    pushUndoSnapshot();
    setCrop(normalizeCropInput({
      left: leftPct,
      top: topPct,
      right: Math.max(0, 100 - leftPct - widthPct),
      bottom: Math.max(0, 100 - topPct - heightPct)
    }));
    setIsCropPreviewLocked(true);
    messages.setStatusMessage(t("cropApplied"));
  }

  function handleSaveCropPreset() {
    if (!hasCrop) {
      messages.setErrorMessage(t("cropRequired"));
      return;
    }
    const name = (presetName || `preset-${new Date().toISOString()}`).trim();
    setCropPresets((current) => [{
      id: Date.now(),
      name,
      crop: normalizeCropInput(crop),
      sourceWidth: Number(metadata?.width) || null,
      sourceHeight: Number(metadata?.height) || null
    }, ...current].slice(0, MAX_PRESETS));
    setPresetName("");
    messages.setStatusMessage(t("cropPresetSaved", name));
    messages.clearErrorOnly();
  }

  // apply a crop preset button
  function handleApplyCropPreset(preset) {
    if (!preset?.crop) return;
    pushUndoSnapshot();
    const sourceWidth = Number(preset.sourceWidth);
    const sourceHeight = Number(preset.sourceHeight);
    const targetWidth = Number(metadata?.width);
    const targetHeight = Number(metadata?.height);
    if (sourceWidth > 0 && sourceHeight > 0 && targetWidth > 0 && targetHeight > 0) {
      const savedCrop = normalizeCropInput(preset.crop);
      const leftPx = (savedCrop.left / 100) * sourceWidth;
      const topPx = (savedCrop.top / 100) * sourceHeight;
      const rightPx = (savedCrop.right / 100) * sourceWidth;
      const bottomPx = (savedCrop.bottom / 100) * sourceHeight;
      setCrop(normalizeCropInput({
        left: (leftPx / targetWidth) * 100,
        top: (topPx / targetHeight) * 100,
        right: (rightPx / targetWidth) * 100,
        bottom: (bottomPx / targetHeight) * 100
      }));
    } else {
      setCrop({ ...preset.crop });
    }
    setIsCropPreviewLocked(true);
    messages.setStatusMessage(t("cropPresetApplied", preset.name));
  }

  // delete a crop preset button
  function handleDeletePreset(id) {
    if (pendingDelete) return;
    setPendingDelete({ id, remaining: 5 });
  }

  // cancel delete a crop preset button
  function cancelDeletePreset() {
    setPendingDelete(null);
    messages.setStatusMessage(t("cropPresetDeleteCanceled"));
  }


  // Export crop presets to a JSON file
  async function handleExportCropPresets() {
    if (isExportingPresetsRef.current) return;
    if (!cropPresets.length) {
      showToast(t("cropPresetsExportEmpty"));
      return;
    }

    isExportingPresetsRef.current = true;
    messages.clearErrorOnly();
    messages.clearStatusOnly();
    try {
      const payload = {
        format: PRESET_FILE_FORMAT,
        version: 1,
        presets: cropPresets.map(({ name, crop, sourceWidth, sourceHeight }) => ({
          name,
          crop,
          sourceWidth: sourceWidth || null,
          sourceHeight: sourceHeight || null
        }))
      };

      const contents = JSON.stringify(payload, null, 2);
      let savedPath;
      if (editorApi?.writePresetFile && cropPresetsExportPath) {
        const fileName = createPresetFileName();
        const filePath = joinPresetPath(cropPresetsExportPath, fileName);
        const result = await editorApi.writePresetFile({ filePath, contents });
        savedPath = result?.filePath || filePath;
      } else {
        const fileName = createPresetFileName();
        const blob = new Blob([contents], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
        savedPath = fileName;
      }

      // download message
      messages.setStatusMessage(t("cropPresetsExported", savedPath));
      showToast(t("cropPresetsExported", savedPath));

    } catch (error) {
      console.error("Failed to export crop presets", error);
      messages.clearStatusOnly();
      messages.setErrorMessage(t("cropPresetsExportFailed"));
      showToast(t("cropPresetsExportFailed"));
    } finally {
      isExportingPresetsRef.current = false;
    }
  }

  // Import crop presets from a JSON file
  async function handleImportCropPresets(file) {
    if (!file) return;

    try {
      const parsed = JSON.parse(await file.text());
      const importedPresets = Array.isArray(parsed) ? parsed : parsed?.presets;
      if (!Array.isArray(importedPresets)) throw new Error("Preset file does not contain a preset array");

      const presetNames = new Set(cropPresets.map((preset) => preset.name.trim().toLocaleLowerCase()));
      const validPresets = importedPresets
        .filter((preset) => typeof preset?.name === "string" && preset.name.trim() && preset.crop)
        .filter((preset) => {
          const name = preset.name.trim();
          const nameKey = name.toLocaleLowerCase();
          if (presetNames.has(nameKey)) return false;
          presetNames.add(nameKey);
          return true;
        })
        .map((preset, index) => ({
          id: Date.now() + index,
          name: preset.name.trim(),
          crop: normalizeCropInput(preset.crop),
          sourceWidth: Number(preset.sourceWidth) || null,
          sourceHeight: Number(preset.sourceHeight) || null
        }));

      if (validPresets.length) {
        setCropPresets((current) => [...validPresets, ...current].slice(0, MAX_PRESETS));
        messages.setStatusMessage(t("cropPresetsImported", validPresets.length));
      } else {
        messages.setStatusMessage(t("cropPresetsImportNoNew"));
      }
      messages.clearErrorOnly();
    } catch (error) {
      console.error("Failed to import crop presets", error);
      messages.setErrorMessage(t("cropPresetsImportFailed"));
    }
  }

  return {
    cropForm,
    cropPresets,
    handleCropFormChange,
    applyCropFromForm,
    handleSaveCropPreset,
    handleApplyCropPreset,
    handleDeletePreset,
    cancelDeletePreset,
    handleExportCropPresets,
    handleImportCropPresets,
    pendingDelete
  };
}

// Owns crop preview locking and clearing actions.
export function useCropActions({
  hasCrop,
  isCropPreviewLocked,
  setIsCropPreviewLocked,
  setCrop,
  emptyCrop,
  pushUndoSnapshot,
  resetCropSelection,
  messages
}) {
  const { t } = useLanguage();
  function handleToggleCropPreviewLock() {
    if (!hasCrop) {
      messages.setErrorMessage(t("cropRequired"));
      return;
    }

    const nextLocked = !isCropPreviewLocked;
    setIsCropPreviewLocked(nextLocked);
    messages.clearErrorOnly();
    messages.setStatusMessage(nextLocked ? t("cropLocked") : t("previewRestored"));
  }

  function handleClearCrop() {
    pushUndoSnapshot();
    setCrop(emptyCrop);
    setIsCropPreviewLocked(false);
    resetCropSelection();
    messages.clearErrorOnly();
    messages.setStatusMessage(t("cropCleared"));
  }

  return { handleToggleCropPreviewLock, handleClearCrop };
}

export function useCropSelection({
  stageRef,
  sourceUrl,
  previewBounds,
  crop,
  hasCrop,
  isCropPreviewLocked,
  setCrop,
  setIsCropPreviewLocked,
  messages,
  pushUndoSnapshot,
  onCropConfirmed
}) {
  const { t } = useLanguage();
  const [isCropSelecting, setIsCropSelecting] = useState(false);
  const [cropDraft, setCropDraft] = useState(null);
  const [cropInteraction, setCropInteraction] = useState(null);

  function resetCropSelection() {
    setCropDraft(null);
    setIsCropSelecting(false);
    setCropInteraction(null);
  }

  useEffect(() => {
    if (!hasCrop || isCropPreviewLocked || isCropSelecting) return undefined;

    function handleCropNudge(event) {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) {
        return;
      }

      event.preventDefault();
      pushUndoSnapshot();
      setCrop((current) => nudgeCrop(current, event.key, event.shiftKey ? 1 : 0.1));
      messages.clearErrorOnly();
    }

    window.addEventListener("keydown", handleCropNudge);
    return () => window.removeEventListener("keydown", handleCropNudge);
  }, [hasCrop, isCropPreviewLocked, isCropSelecting, messages, pushUndoSnapshot, setCrop]);

  function getPreviewPoint(clientX, clientY) {
    const stage = stageRef.current;
    if (!stage || !previewBounds) return null;
    const stageRect = stage.getBoundingClientRect();
    return getCropPreviewPoint(clientX, clientY, {
      left: stageRect.left + stage.clientLeft,
      top: stageRect.top + stage.clientTop
    }, previewBounds);
  }

  function handleStartCropSelection() {
    if (!sourceUrl || !previewBounds) return;
    if (hasCrop) {
      setIsCropPreviewLocked(true);
      setCropDraft(createDraftFromCropPercent(crop, previewBounds));
    } else {
      setIsCropPreviewLocked(false);
      setCropDraft(null);
    }
    setIsCropSelecting(true);
    messages.setStatusMessage(t("cropInstruction"));
  }

  function handlePreviewPointerDown(event) {
    const point = getPreviewPoint(event.clientX, event.clientY);
    const canEditExisting = hasCrop && !isCropPreviewLocked;
    if (!point || (!isCropSelecting && !canEditExisting)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const activeDraft = cropDraft || (canEditExisting ? createDraftFromCropPercent(crop, previewBounds) : null);
    if (activeDraft) {
      const isFullViewportDraft = previewBounds &&
        activeDraft.startX === 0 && activeDraft.startY === 0 &&
        activeDraft.endX === previewBounds.width && activeDraft.endY === previewBounds.height;
      if (isFullViewportDraft && hasCrop) {
        setCropDraft({ startX: point.x, startY: point.y, endX: point.x, endY: point.y });
        setCropInteraction({ mode: "new", pointerStart: { x: point.x, y: point.y }, restoreUnlocked: canEditExisting });
        return;
      }
      const left = Math.min(activeDraft.startX, activeDraft.endX);
      const top = Math.min(activeDraft.startY, activeDraft.endY);
      const right = Math.max(activeDraft.startX, activeDraft.endX);
      const bottom = Math.max(activeDraft.startY, activeDraft.endY);
      const edgeThreshold = 12;
      const resizeTarget = event.target instanceof Element
        ? event.target.closest("[data-crop-resize]")?.dataset.cropResize
        : null;
      const resizeEdges = {
        left: resizeTarget === "left" || Math.abs(point.x - left) <= edgeThreshold,
        right: resizeTarget === "right" || Math.abs(point.x - right) <= edgeThreshold,
        top: resizeTarget === "top" || Math.abs(point.y - top) <= edgeThreshold,
        bottom: resizeTarget === "bottom" || Math.abs(point.y - bottom) <= edgeThreshold
      };
      if ((resizeEdges.left || resizeEdges.right || resizeEdges.top || resizeEdges.bottom) &&
          point.x >= left - edgeThreshold && point.x <= right + edgeThreshold &&
          point.y >= top - edgeThreshold && point.y <= bottom + edgeThreshold) {
        setCropDraft(activeDraft);
        setCropInteraction({
          mode: "resize",
          edges: resizeEdges,
          originDraft: { ...activeDraft },
          restoreUnlocked: canEditExisting
        });
        return;
      }
      if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom) {
        setCropDraft(activeDraft);
        setCropInteraction({
          mode: "move",
          originDraft: { ...activeDraft },
          pointerStart: { x: point.x, y: point.y },
          restoreUnlocked: canEditExisting
        });
        return;
      }
    }
    if (canEditExisting) return;
    setCropDraft({ startX: point.x, startY: point.y, endX: point.x, endY: point.y });
    setCropInteraction({ mode: "new", pointerStart: { x: point.x, y: point.y }, restoreUnlocked: false });
  }

  function handlePreviewPointerMove(event) {
    if (!cropDraft || !previewBounds) return;
    const point = getPreviewPoint(event.clientX, event.clientY);
    if (!point) return;
    if (cropInteraction?.mode === "move") {
      const origin = cropInteraction.originDraft;
      const left = Math.min(origin.startX, origin.endX);
      const top = Math.min(origin.startY, origin.endY);
      const right = Math.max(origin.startX, origin.endX);
      const bottom = Math.max(origin.startY, origin.endY);
      const dx = clamp(
        point.x - cropInteraction.pointerStart.x,
        -left,
        previewBounds.width - right
      );
      const dy = clamp(
        point.y - cropInteraction.pointerStart.y,
        -top,
        previewBounds.height - bottom
      );
      setCropDraft({
        startX: origin.startX + dx,
        startY: origin.startY + dy,
        endX: origin.endX + dx,
        endY: origin.endY + dy
      });
      return;
    }
    if (cropInteraction?.mode === "resize") {
      const origin = cropInteraction.originDraft;
      const left = Math.min(origin.startX, origin.endX);
      const top = Math.min(origin.startY, origin.endY);
      const right = Math.max(origin.startX, origin.endX);
      const bottom = Math.max(origin.startY, origin.endY);
      const minSize = 12;
      setCropDraft({
        startX: cropInteraction.edges.left ? clamp(point.x, 0, right - minSize) : left,
        startY: cropInteraction.edges.top ? clamp(point.y, 0, bottom - minSize) : top,
        endX: cropInteraction.edges.right ? clamp(point.x, left + minSize, previewBounds.width) : right,
        endY: cropInteraction.edges.bottom ? clamp(point.y, top + minSize, previewBounds.height) : bottom
      });
      return;
    }
    setCropDraft((current) => updateCropDraft(current, point, previewBounds));
  }

  function handlePreviewPointerUp(event) {
    if (!cropDraft || !previewBounds) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const nextCrop = finalizeCropSelection(cropDraft, previewBounds, null);
    if (!nextCrop) {
      messages.setStatusMessage(t("cropSelectAgain"));
      setCropDraft(null);
      setCropInteraction(null);
      return;
    }
    pushUndoSnapshot();
    setCrop(nextCrop);
    setCropDraft(null);
    setIsCropSelecting(false);
    setIsCropPreviewLocked(!cropInteraction?.restoreUnlocked);
    setCropInteraction(null);
    messages.clearErrorOnly();
    messages.setStatusMessage(t("cropUpdated"));
    onCropConfirmed?.(nextCrop);
  }

  return { isCropSelecting, cropDraft, resetCropSelection, handleStartCropSelection, handlePreviewPointerDown, handlePreviewPointerMove, handlePreviewPointerUp };
}
