"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { CheforaCookingLoader } from "@/components/CheforaCookingLoader";
import {
  generateRecipes,
  toggleRecipeFavorite,
  type RecipeData,
} from "@/lib/api/recipes";
import {
  confirmScanIngredients,
  createManualScan,
  fetchRecentScans,
  fetchScan,
  uploadIngredientPhoto,
  type IngredientItem,
  type ScanData,
} from "@/lib/api/scans";
import { parseManualIngredients } from "@/lib/ingredients";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 10 * 1024 * 1024;

interface EditableRow {
  key: string;
  name: string;
  quantity: string;
  unit: string;
  confidence: number | null;
}

interface PendingDuplicate {
  existingKey: string;
  existingName: string;
  existingQuantity: string;
  existingUnit: string;
  candidateName: string;
  candidateQuantity: string;
  candidateUnit: string;
}

function toEditableRows(
  items: IngredientItem[],
  nextId: () => number
): EditableRow[] {
  return items.map((item) => ({
    key: `row-${nextId()}-${item.name}`,
    name: item.name,
    quantity: item.quantity != null ? String(item.quantity) : "",
    unit: item.unit ?? "",
    confidence: item.confidence ?? null,
  }));
}

function parsePositiveQuantity(raw: string): number | null | "invalid" {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return "invalid";
  return num;
}

export function IngredientScanner() {
  const manualNameInputRef = useRef<HTMLTextAreaElement | null>(null);
  const nextRowSeqRef = useRef(0);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [activeScan, setActiveScan] = useState<ScanData | null>(null);
  const [recentScans, setRecentScans] = useState<ScanData[]>([]);
  const [rows, setRows] = useState<EditableRow[]>([]);

  const [manualName, setManualName] = useState("");
  const [manualQuantity, setManualQuantity] = useState("");
  const [manualUnit, setManualUnit] = useState("");
  const [pendingDuplicate, setPendingDuplicate] =
    useState<PendingDuplicate | null>(null);
  const [pendingBatchDuplicates, setPendingBatchDuplicates] = useState<
    string[]
  >([]);

  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [generatedRecipes, setGeneratedRecipes] = useState<RecipeData[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  async function getAccessToken(): Promise<string> {
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError || !session?.access_token) {
      throw new Error("Your session has expired. Please log in again.");
    }
    return session.access_token;
  }

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("ingredients");
    if (!raw) return;

    const parsed = parseManualIngredients(raw);
    if (parsed.length === 0) return;

    const prefilled = toEditableRows(
      parsed.map((name) => ({
        name,
        quantity: null,
        unit: null,
        confidence: null,
      })),
      () => {
        nextRowSeqRef.current += 1;
        return nextRowSeqRef.current;
      }
    );

    setRows((prev) => (prev.length === 0 ? prefilled : prev));
    setHasUnsavedEdits(true);
    setNotice(
      `Loaded ${parsed.length} ingredient(s) into your basket. Edit if needed and click Confirm ingredients.`
    );
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getAccessToken();
        const scans = await fetchRecentScans(token);
        if (active) {
          setRecentScans(scans);
        }
      } catch {
        // Non-fatal on initial load; upload/confirm still handles auth cleanly
      } finally {
        if (active) {
          setLoadingHistory(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  function applyScan(scan: ScanData, mergeManualRows: EditableRow[] = []) {
    setActiveScan(scan);
    setPendingDuplicate(null);
    setPendingBatchDuplicates([]);
    setHasUnsavedEdits(mergeManualRows.length > 0);
    setGeneratedRecipes([]);
    const sourceItems =
      scan.confirmed_ingredients && scan.confirmed_ingredients.length > 0
        ? scan.confirmed_ingredients
        : scan.detected_ingredients;
    const scanRows = toEditableRows(sourceItems, () => {
      nextRowSeqRef.current += 1;
      return nextRowSeqRef.current;
    });
    setRows([...scanRows, ...mergeManualRows]);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setNotice(null);
    const file = event.target.files?.[0] ?? null;

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      setSelectedFile(null);
      setError(
        "Unsupported file type. Please choose a JPEG, PNG, or WebP image."
      );
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setError("Image exceeds the 10 MB size limit.");
      return;
    }

    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!selectedFile) {
      setError("Please select an ingredient photo first.");
      return;
    }

    // Preserve any ingredients the user already added manually before uploading a photo.
    const existingManualRows =
      !activeScan && rows.length > 0
        ? rows.filter((r) => r.name.trim().length > 0)
        : [];

    setUploading(true);
    try {
      const token = await getAccessToken();
      const scan = await uploadIngredientPhoto(token, selectedFile);
      applyScan(scan, existingManualRows);
      setRecentScans((prev) => [scan, ...prev.filter((s) => s.id !== scan.id)]);

      if (scan.detected_ingredients.length === 0) {
        setNotice(
          "No ingredients were clearly detected in the photo. You can add ingredients manually below."
        );
      } else {
        setNotice(
          `Detected ${scan.detected_ingredients.length} ingredient(s). Review, edit, or add items manually and confirm.`
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to analyze photo.");
    } finally {
      setUploading(false);
    }
  }

  function clearManualInputs() {
    setManualName("");
    setManualQuantity("");
    setManualUnit("");
    setPendingDuplicate(null);
    manualNameInputRef.current?.focus();
  }

  function appendManualRows(
    items: Array<{ name: string; quantity: string; unit: string }>
  ) {
    setRows((prev) => [
      ...prev,
      ...items.map((item) => {
        nextRowSeqRef.current += 1;
        return {
          key: `manual-${nextRowSeqRef.current}-${item.name}`,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          confidence: null,
        };
      }),
    ]);
    setHasUnsavedEdits(true);
    clearManualInputs();
  }

  function handleManualKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  function handleManualAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setPendingDuplicate(null);
    setPendingBatchDuplicates([]);

    const parsedNames = parseManualIngredients(manualName);
    if (parsedNames.length === 0) {
      setError("Enter at least one ingredient name before clicking Add.");
      return;
    }

    // Single-ingredient entry preserves quantity/unit and interactive duplicate resolution.
    if (parsedNames.length === 1) {
      const singleName = parsedNames[0];
      const parsedQty = parsePositiveQuantity(manualQuantity);
      if (parsedQty === "invalid") {
        setError("Quantity must be a positive number.");
        return;
      }

      const trimmedUnit = manualUnit.trim().replace(/\s+/g, " ");
      const existing = rows.find(
        (row) => row.name.trim().toLowerCase() === singleName.toLowerCase()
      );

      if (existing) {
        setPendingDuplicate({
          existingKey: existing.key,
          existingName: existing.name.trim(),
          existingQuantity: existing.quantity,
          existingUnit: existing.unit,
          candidateName: singleName,
          candidateQuantity: parsedQty != null ? String(parsedQty) : "",
          candidateUnit: trimmedUnit,
        });
        return;
      }

      appendManualRows([
        {
          name: singleName,
          quantity: parsedQty != null ? String(parsedQty) : "",
          unit: trimmedUnit,
        },
      ]);
      return;
    }

    // Multi-ingredient entry (comma or newline separated)
    if (manualQuantity.trim() || manualUnit.trim()) {
      setError(
        "Leave quantity and unit blank when adding multiple ingredients at once—you can edit each row afterward."
      );
      return;
    }

    const seen = new Set(rows.map((r) => r.name.trim().toLowerCase()));
    const toAdd: Array<{ name: string; quantity: string; unit: string }> = [];
    const duplicates: string[] = [];

    for (const name of parsedNames) {
      const lower = name.toLowerCase();
      if (seen.has(lower)) {
        duplicates.push(name);
      } else {
        seen.add(lower);
        toAdd.push({ name, quantity: "", unit: "" });
      }
    }

    if (toAdd.length > 0) {
      appendManualRows(toAdd);
      setNotice(`Added ${toAdd.length} ingredient(s) to your list.`);
    } else {
      clearManualInputs();
    }

    if (duplicates.length > 0) {
      setPendingBatchDuplicates(duplicates);
    }
  }

  function handleAddBatchDuplicates() {
    if (pendingBatchDuplicates.length === 0) return;
    appendManualRows(
      pendingBatchDuplicates.map((name) => ({
        name,
        quantity: "",
        unit: "",
      }))
    );
    setPendingBatchDuplicates([]);
  }

  function handleMergeDuplicate() {
    if (!pendingDuplicate) return;
    const existingQty = parsePositiveQuantity(pendingDuplicate.existingQuantity);
    const addedQty = parsePositiveQuantity(pendingDuplicate.candidateQuantity);
    if (
      existingQty === "invalid" ||
      addedQty === "invalid" ||
      existingQty == null ||
      addedQty == null
    ) {
      return;
    }

    const combined = Number((existingQty + addedQty).toFixed(3));
    setRows((prev) =>
      prev.map((row) =>
        row.key === pendingDuplicate.existingKey
          ? {
              ...row,
              quantity: String(combined),
              unit: row.unit.trim() || pendingDuplicate.candidateUnit,
            }
          : row
      )
    );
    setHasUnsavedEdits(true);
    clearManualInputs();
    setNotice(
      `Updated "${pendingDuplicate.existingName}" quantity to ${combined}${
        pendingDuplicate.existingUnit || pendingDuplicate.candidateUnit
          ? ` ${pendingDuplicate.existingUnit || pendingDuplicate.candidateUnit}`
          : ""
      }.`
    );
  }

  async function handleSelectRecent(scanId: string) {
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessToken();
      const scan = await fetchScan(token, scanId);
      applyScan(scan);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to load scan.");
    }
  }

  function updateRow(key: string, patch: Partial<EditableRow>) {
    setRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
    setHasUnsavedEdits(true);
  }

  function removeRow(key: string) {
    setRows((prev) => prev.filter((row) => row.key !== key));
    setHasUnsavedEdits(true);
    if (pendingDuplicate?.existingKey === key) {
      setPendingDuplicate(null);
    }
  }

  function handleQuickAddStaple(stapleName: string) {
    setError(null);
    setNotice(null);
    setPendingDuplicate(null);
    setPendingBatchDuplicates([]);

    const existing = rows.find(
      (row) => row.name.trim().toLowerCase() === stapleName.toLowerCase()
    );
    if (existing) {
      setPendingDuplicate({
        existingKey: existing.key,
        existingName: existing.name.trim(),
        existingQuantity: existing.quantity,
        existingUnit: existing.unit,
        candidateName: stapleName,
        candidateQuantity: "",
        candidateUnit: "",
      });
      return;
    }

    appendManualRows([{ name: stapleName, quantity: "", unit: "" }]);
    setNotice(`Added "${stapleName}" to your ingredient list.`);
  }

  function handleStartNew() {
    setError(null);
    setNotice(null);
    setActiveScan(null);
    setRows([]);
    setPendingDuplicate(null);
    setPendingBatchDuplicates([]);
    setHasUnsavedEdits(false);
    setGeneratedRecipes([]);
    setSelectedFile(null);
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }
  }

  async function handleConfirm() {
    setError(null);
    setNotice(null);

    const normalized: IngredientItem[] = [];
    for (const row of rows) {
      const trimmedName = row.name.trim().replace(/\s+/g, " ");
      if (!trimmedName) {
        setError("Every ingredient row must have a name (or remove blank rows).");
        return;
      }

      const parsedQty = parsePositiveQuantity(row.quantity);
      if (parsedQty === "invalid") {
        setError(`Quantity for "${trimmedName}" must be a positive number.`);
        return;
      }

      normalized.push({
        name: trimmedName,
        quantity: parsedQty,
        unit: row.unit.trim().replace(/\s+/g, " ") || null,
        confidence: row.confidence,
      });
    }

    if (normalized.length === 0) {
      setError("Add at least one ingredient before confirming.");
      return;
    }

    setConfirming(true);
    try {
      const token = await getAccessToken();
      const saved = activeScan
        ? await confirmScanIngredients(token, activeScan.id, normalized)
        : await createManualScan(token, normalized);

      applyScan(saved);
      setRecentScans((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setNotice(
        `Confirmed ${normalized.length} ingredient(s). You can now click Generate Recipe.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to confirm ingredients."
      );
    } finally {
      setConfirming(false);
    }
  }

  async function handleGenerateRecipes() {
    if (!activeScan || activeScan.status !== "confirmed" || hasUnsavedEdits) {
      setError("Please confirm your ingredient list before generating recipes.");
      return;
    }

    const confirmedItems = activeScan.confirmed_ingredients;
    if (!confirmedItems || confirmedItems.length === 0) {
      setError("Add and confirm at least one ingredient first.");
      return;
    }

    setError(null);
    setNotice(null);
    setGenerating(true);
    try {
      const token = await getAccessToken();
      const recipes = await generateRecipes(token, {
        scan_id: activeScan.id,
        ingredients: confirmedItems,
      });
      const safeRecipes = Array.isArray(recipes) ? recipes : [];
      setGeneratedRecipes(safeRecipes);
      setNotice(
        `Generated ${safeRecipes.length} distinct recipe options and saved them to My Recipes.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to generate recipes."
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleTogglePinRecipe(recipe: RecipeData) {
    setError(null);
    setPinningId(recipe.id);
    try {
      const token = await getAccessToken();
      const updated = await toggleRecipeFavorite(
        token,
        recipe.id,
        !recipe.is_favorite
      );
      setGeneratedRecipes((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update favorite status."
      );
    } finally {
      setPinningId(null);
    }
  }

  const displayPreviewUrl = activeScan?.image_preview_url || localPreviewUrl;

  const canMergeDuplicate = Boolean(
    pendingDuplicate &&
      pendingDuplicate.existingQuantity.trim() &&
      pendingDuplicate.candidateQuantity.trim() &&
      (pendingDuplicate.existingUnit.trim().toLowerCase() ===
        pendingDuplicate.candidateUnit.trim().toLowerCase() ||
        !pendingDuplicate.existingUnit.trim() ||
        !pendingDuplicate.candidateUnit.trim())
  );

  return (
    <div className="space-y-8">
      {error && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-3.5 text-sm font-medium text-[#70463F]">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-white p-3.5 text-sm font-semibold text-[#70463F]">
          &#10003; {notice}
        </p>
      )}

      {/* Dual Input Workspace */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Upload Photo Card */}
        <form
          onSubmit={handleUpload}
          className="journal-card flex flex-col justify-between gap-4 rounded-3xl p-6"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#70463F] bg-[#D98289] text-sm text-[#70463F]">
                  &#128247;
                </span>
                <h2 className="font-display text-lg font-bold text-[#70463F]">
                  Scan with a photo
                </h2>
              </div>
              <span className="rounded-full border border-[#70463F]/40 bg-[#FFF5E9] px-3 py-0.5 text-xs font-semibold text-[#70463F]">
                AI Vision
              </span>
            </div>

            <div className="rounded-2xl border-2 border-dashed border-[#D98289] bg-[#FFF5E9]/70 p-5 text-center">
              <p className="font-display text-sm font-bold text-[#70463F]">
                Choose your fridge or counter photo
              </p>
              <p className="mt-1 text-xs text-[#70463F]/75">
                Supports JPEG, PNG, or WebP up to 10 MB.
              </p>
              <div className="mt-4">
                <input
                  id="ingredientPhoto"
                  aria-label="Upload ingredient photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="block w-full max-w-full cursor-pointer overflow-hidden text-ellipsis rounded-full border-[1.5px] border-[#70463F] bg-white px-3 py-2 text-xs text-[#70463F] file:mr-2.5 file:cursor-pointer file:rounded-full file:border file:border-[#70463F] file:bg-[#D98289] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#70463F]"
                />
              </div>
            </div>

            {displayPreviewUrl && (
              <div className="overflow-hidden rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={displayPreviewUrl}
                  alt="Uploaded ingredients preview"
                  className="mx-auto max-h-48 w-auto rounded-xl object-contain"
                />
              </div>
            )}
          </div>

          <div className="space-y-3">
            {uploading ? (
              <CheforaCookingLoader
                variant="scan"
                title="Scanning your photo..."
                subtitle="Spotting ingredients and estimating quantities."
              />
            ) : (
              <p className="rounded-2xl border border-[#70463F]/30 bg-[#FFF5E9]/80 px-3.5 py-2 text-xs text-[#70463F]/80">
                Tip: Spread ingredients out in bright kitchen light for the best
                recognition accuracy.
              </p>
            )}
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="stitch-btn-primary w-full rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
            >
              {uploading ? "Analyzing photo..." : "Upload & detect ingredients"}
            </button>
          </div>
        </form>

        {/* Manual Entry Card */}
        <form
          onSubmit={handleManualAdd}
          className="journal-card flex flex-col justify-between gap-4 rounded-3xl p-6"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#70463F] bg-[#70463F] text-sm text-white">
                  &#9998;
                </span>
                <h2 className="font-display text-lg font-bold text-[#70463F]">
                  Type ingredients manually
                </h2>
              </div>
              <span className="rounded-full border border-[#70463F]/40 bg-[#FFF5E9] px-3 py-0.5 text-xs font-semibold text-[#70463F]">
                {rows.length} in basket
              </span>
            </div>

            <div className="space-y-2.5">
              <textarea
                ref={manualNameInputRef}
                rows={2}
                value={manualName}
                onChange={(e) => {
                  setManualName(e.target.value);
                  if (pendingDuplicate) setPendingDuplicate(null);
                  if (pendingBatchDuplicates.length > 0) {
                    setPendingBatchDuplicates([]);
                  }
                }}
                onKeyDown={handleManualKeyDown}
                placeholder="e.g. tomato, onion, chilli, pasta (press Enter to add)"
                aria-label="Manual ingredient name"
                className="w-full rounded-2xl border-[1.5px] border-[#70463F]/60 bg-white px-4 py-2.5 text-sm focus:border-[#D98289] focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={manualQuantity}
                  onChange={(e) => setManualQuantity(e.target.value)}
                  placeholder="Qty (single item)"
                  aria-label="Manual ingredient quantity"
                  className="w-full rounded-full border-[1.5px] border-[#70463F]/50 bg-white px-4 py-2 text-sm focus:border-[#D98289] focus:outline-none"
                />
                <input
                  type="text"
                  value={manualUnit}
                  onChange={(e) => setManualUnit(e.target.value)}
                  placeholder="Unit (g, pcs, tbsp)"
                  aria-label="Manual ingredient unit"
                  className="w-full rounded-full border-[1.5px] border-[#70463F]/50 bg-white px-4 py-2 text-sm focus:border-[#D98289] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#70463F]/75">
                Quick-add pantry staples:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {["Eggs", "Olive Oil", "Garlic", "Lemon"].map((staple) => (
                  <button
                    key={staple}
                    type="button"
                    onClick={() => handleQuickAddStaple(staple)}
                    className="ingredient-chip rounded-full border border-[#70463F]/50 bg-[#FFF5E9] px-3 py-1 text-xs font-semibold text-[#70463F] hover:border-[#70463F] hover:bg-white"
                  >
                    + {staple}
                  </button>
                ))}
              </div>
            </div>

            {pendingDuplicate && (
              <div className="space-y-2 rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-3.5 text-xs text-[#70463F]">
                <p className="font-semibold">
                  &quot;{pendingDuplicate.existingName}&quot; is already in your
                  list
                  {pendingDuplicate.existingQuantity
                    ? ` (${pendingDuplicate.existingQuantity}${
                        pendingDuplicate.existingUnit
                          ? ` ${pendingDuplicate.existingUnit}`
                          : ""
                      })`
                    : ""}
                  .
                </p>
                <div className="flex flex-wrap gap-2">
                  {canMergeDuplicate && (
                    <button
                      type="button"
                      onClick={handleMergeDuplicate}
                      className="rounded-full border border-[#70463F] bg-[#D98289] px-3 py-1 font-semibold text-[#70463F]"
                    >
                      Add to existing (+{pendingDuplicate.candidateQuantity}
                      {pendingDuplicate.candidateUnit
                        ? ` ${pendingDuplicate.candidateUnit}`
                        : ""}
                      )
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      appendManualRows([
                        {
                          name: pendingDuplicate.candidateName,
                          quantity: pendingDuplicate.candidateQuantity,
                          unit: pendingDuplicate.candidateUnit,
                        },
                      ])
                    }
                    className="rounded-full border border-[#70463F] bg-white px-3 py-1 font-semibold text-[#70463F]"
                  >
                    Add as separate item
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDuplicate(null)}
                    className="px-2 py-1 font-medium underline"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {pendingBatchDuplicates.length > 0 && (
              <div className="space-y-2 rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-3.5 text-xs text-[#70463F]">
                <p className="font-semibold">
                  Already in your list (not overwritten):{" "}
                  {pendingBatchDuplicates.join(", ")}.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleAddBatchDuplicates}
                    className="rounded-full border border-[#70463F] bg-white px-3 py-1 font-semibold text-[#70463F]"
                  >
                    Add duplicate(s) anyway
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingBatchDuplicates([])}
                    className="px-2 py-1 font-medium underline"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="stitch-btn-secondary w-full rounded-full px-5 py-2.5 text-sm"
          >
            + Add ingredient
          </button>
        </form>
      </div>

      {/* Ingredient Basket / Confirmation Section */}
      <section className="journal-card space-y-5 rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-hand text-base font-bold text-[#70463F]">
              Step 2 &middot; Review &amp; edit
            </p>
            <h2 className="font-display text-xl font-bold text-[#70463F]">
              Your ingredient basket ({rows.length})
            </h2>
            <p className="text-xs text-[#70463F]/75">
              {activeScan
                ? `Active record: ${
                    activeScan.image_storage_path ? "Photo scan" : "Manual list"
                  } · Status: ${activeScan.status}`
                : "Manual list (click Confirm ingredients before generating)"}
            </p>
          </div>
          {(rows.length > 0 || activeScan) && (
            <button
              type="button"
              onClick={handleStartNew}
              className="rounded-full border-[1.5px] border-[#70463F]/60 bg-[#FFF5E9] px-4 py-1.5 text-xs font-semibold text-[#70463F] transition-colors hover:border-[#70463F] hover:bg-white"
            >
              Clear &amp; start new
            </button>
          )}
        </div>

        {rows.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-[#70463F]/35 bg-[#FFF5E9]/70 p-6 text-center text-sm text-[#70463F]/80">
            Your ingredient basket is empty. Upload a photo or add ingredients
            manually above to start cooking.
          </div>
        ) : (
          <div className="space-y-2.5">
            {rows.map((row) => (
              <div
                key={row.key}
                className="animate-fade-up grid grid-cols-1 gap-2.5 rounded-2xl border-[1.5px] border-[#70463F]/40 bg-[#FFF5E9]/75 p-3 sm:grid-cols-12 sm:items-center"
              >
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => updateRow(row.key, { name: e.target.value })}
                  placeholder="Ingredient name"
                  aria-label="Ingredient name"
                  className="rounded-full border border-[#70463F]/50 bg-white px-3.5 py-1.5 text-sm sm:col-span-5"
                />
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={row.quantity}
                  onChange={(e) =>
                    updateRow(row.key, { quantity: e.target.value })
                  }
                  placeholder="Qty"
                  aria-label="Quantity"
                  className="rounded-full border border-[#70463F]/50 bg-white px-3.5 py-1.5 text-sm sm:col-span-2"
                />
                <input
                  type="text"
                  value={row.unit}
                  onChange={(e) => updateRow(row.key, { unit: e.target.value })}
                  placeholder="Unit (g, pcs)"
                  aria-label="Unit"
                  className="rounded-full border border-[#70463F]/50 bg-white px-3.5 py-1.5 text-sm sm:col-span-3"
                />
                <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                  <span className="rounded-full border border-[#70463F]/30 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#70463F]">
                    {row.confidence != null
                      ? `${Math.round(row.confidence * 100)}% AI`
                      : "Manual"}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    className="rounded-full px-2 py-0.5 text-xs font-semibold text-[#70463F] underline hover:bg-white"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-[#70463F]/20 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={confirming || generating || rows.length === 0}
              className="stitch-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-5 py-2 text-sm disabled:opacity-50 sm:w-auto"
            >
              {confirming ? "Saving..." : "Confirm ingredients"}
            </button>
            <button
              type="button"
              onClick={handleGenerateRecipes}
              disabled={
                generating ||
                confirming ||
                rows.length === 0 ||
                activeScan?.status !== "confirmed" ||
                hasUnsavedEdits
              }
              className="stitch-btn-primary inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-6 py-2 text-sm font-bold disabled:opacity-50 sm:w-auto"
            >
              {generating ? "Cooking up 3 recipes..." : "Generate 3 Recipes"}
            </button>
          </div>

          {activeScan?.status === "confirmed" && !hasUnsavedEdits ? (
            <span className="rounded-full border border-[#70463F] bg-[#FFF5E9] px-3 py-1 text-xs font-semibold text-[#70463F]">
              &#10003; Confirmed ({activeScan.confirmed_ingredients?.length ?? 0}{" "}
              saved)
            </span>
          ) : (
            rows.length > 0 && (
              <span className="text-xs text-[#70463F]/75">
                Confirm your basket to unlock 3-recipe generation.
              </span>
            )
          )}
        </div>

        {generating && (
          <CheforaCookingLoader
            variant="pot"
            title="Something delicious is cooking..."
            subtitle="Whisking up 3 tailored recipes, CulinaryDB inspirations, and USDA nutrition."
          />
        )}
      </section>

      {/* 3 Generated Recipe Option Cards */}
      {generatedRecipes.length > 0 && (
        <section className="animate-fade-up space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="inline-flex rounded-full border border-[#70463F] bg-[#D98289] px-3 py-0.5 font-hand text-base font-bold text-[#70463F]">
                Fresh from your pantry
              </span>
              <h2 className="mt-1 font-display text-2xl font-bold text-[#70463F]">
                Choose a Recipe ({generatedRecipes.length} Options)
              </h2>
              <p className="text-xs text-[#70463F]/80">
                Click any card to open full ingredients, step-by-step
                instructions, and USDA nutrition details.
              </p>
            </div>
            <Link
              href="/recipes"
              className="rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-1.5 text-xs font-semibold text-[#70463F] hover:bg-[#FFF5E9]"
            >
              View all in My Recipes &rarr;
            </Link>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {generatedRecipes.map((recipe, index) => {
              const totalMinutes =
                (recipe.prep_time_minutes ?? 0) +
                (recipe.cook_time_minutes ?? 0);
              const calories =
                recipe.nutrition_per_serving?.calories_kcal != null
                  ? `${Math.round(recipe.nutrition_per_serving.calories_kcal)} kcal / serving`
                  : "Calories unavailable";
              const ragCount = recipe.rag_source_ids?.length ?? 0;

              return (
                <article
                  key={recipe.id}
                  style={{ animationDelay: `${index * 90}ms` }}
                  className="journal-card-interactive animate-fade-up flex flex-col justify-between overflow-hidden rounded-3xl"
                >
                  <Link
                    href={`/recipes/${recipe.id}`}
                    className="block flex-1 space-y-3 p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full border border-[#70463F] bg-[#70463F] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-white">
                        {recipe.difficulty}
                      </span>
                      {ragCount > 0 && (
                        <span className="rounded-full border border-[#70463F]/40 bg-[#FFF5E9] px-2.5 py-0.5 text-[11px] font-medium text-[#70463F]">
                          CulinaryDB inspired
                        </span>
                      )}
                    </div>

                    <h3 className="font-display text-lg font-bold leading-snug text-[#70463F]">
                      {recipe.title}
                    </h3>

                    {recipe.description && (
                      <p className="line-clamp-3 text-sm leading-relaxed text-[#70463F]/80">
                        {recipe.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#70463F]/20 pt-3 text-xs font-medium text-[#70463F]/85">
                      <span>
                        {totalMinutes > 0
                          ? `${totalMinutes} min`
                          : "Time varies"}
                      </span>
                      <span aria-hidden="true">&bull;</span>
                      <span>{calories}</span>
                    </div>
                  </Link>

                  <div className="flex items-center justify-between border-t-[1.5px] border-[#70463F]/25 bg-[#FFF5E9]/70 px-5 py-3">
                    <Link
                      href={`/recipes/${recipe.id}`}
                      className="text-xs font-bold text-[#70463F] underline decoration-[#D98289] decoration-2 underline-offset-4 hover:text-[#D98289]"
                    >
                      Open recipe &rarr;
                    </Link>
                    <button
                      type="button"
                      disabled={pinningId === recipe.id}
                      onClick={() => handleTogglePinRecipe(recipe)}
                      className={`rounded-full border-[1.5px] px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        recipe.is_favorite
                          ? "border-[#70463F] bg-[#D98289] text-[#70463F]"
                          : "border-[#70463F]/60 bg-white text-[#70463F] hover:border-[#70463F]"
                      }`}
                    >
                      {pinningId === recipe.id
                        ? "Saving..."
                        : recipe.is_favorite
                          ? "Pinned"
                          : "Pin"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Scans History */}
      {!loadingHistory && recentScans.length > 0 && (
        <section className="journal-card space-y-3 rounded-3xl p-5 text-sm">
          <h3 className="font-display text-base font-bold text-[#70463F]">
            Recent ingredient lists
          </h3>
          <ul className="divide-y divide-[#70463F]/15">
            {recentScans.map((scan) => (
              <li
                key={scan.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <span className="text-[#70463F]/85">
                  {new Date(scan.created_at).toLocaleString()} &middot;{" "}
                  <span className="font-semibold text-[#70463F]">
                    {scan.image_storage_path ? "Photo" : "Manual"}
                  </span>{" "}
                  &middot; {scan.status} &middot;{" "}
                  {
                    (scan.confirmed_ingredients ?? scan.detected_ingredients)
                      .length
                  }{" "}
                  ingredient(s)
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectRecent(scan.id)}
                  className="rounded-full border border-[#70463F]/50 bg-[#FFF5E9] px-3 py-1 font-semibold text-[#70463F] hover:border-[#70463F] hover:bg-[#D98289]/30"
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
