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
    <div className="space-y-6">
      {error && (
        <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          {notice}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <form
          onSubmit={handleUpload}
          className="space-y-4 rounded-lg border border-[#E7DFD3] bg-white p-5 shadow-xs"
        >
          <div className="space-y-1">
            <h2 className="text-base font-semibold">Upload a photo</h2>
            <p className="text-xs text-[#5C554C]">
              JPEG, PNG, or WebP · max 10 MB. AI detects visible ingredients.
            </p>
          </div>

          <input
            id="ingredientPhoto"
            aria-label="Upload ingredient photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="block w-full rounded border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-1.5 text-sm"
          />

          {displayPreviewUrl && (
            <div className="overflow-hidden rounded border border-[#E7DFD3] bg-[#FAF7F2] p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayPreviewUrl}
                alt="Uploaded ingredients preview"
                className="max-h-48 w-auto rounded object-contain"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="rounded bg-[#C2592B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A6471E] disabled:opacity-50"
          >
            {uploading ? "Analyzing photo..." : "Upload & detect ingredients"}
          </button>
        </form>

        <form
          onSubmit={handleManualAdd}
          className="space-y-4 rounded-lg border border-[#E7DFD3] bg-white p-5 shadow-xs"
        >
          <div className="space-y-1">
            <h2 className="text-base font-semibold">Add ingredients manually</h2>
            <p className="text-xs text-[#5C554C]">
              Enter one ingredient or paste a comma/newline-separated list, then
              press Enter or click Add.
            </p>
          </div>

          <div className="space-y-2">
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
              placeholder="e.g. tomato, onion, chilli, pasta"
              aria-label="Manual ingredient name"
              className="w-full rounded border border-[#E7DFD3] bg-white px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="any"
                min="0"
                value={manualQuantity}
                onChange={(e) => setManualQuantity(e.target.value)}
                placeholder="Qty (single item)"
                aria-label="Manual ingredient quantity"
                className="w-full rounded border border-[#E7DFD3] bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={manualUnit}
                onChange={(e) => setManualUnit(e.target.value)}
                placeholder="Unit (e.g. g, pcs, tbsp)"
                aria-label="Manual ingredient unit"
                className="w-full rounded border border-[#E7DFD3] bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="rounded border border-[#C2592B] bg-white px-4 py-2 text-sm font-medium text-[#C2592B] hover:bg-[#FAF7F2]"
          >
            Add ingredient
          </button>

          {pendingDuplicate && (
            <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <p>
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
                    className="rounded bg-zinc-900 px-2.5 py-1 text-white"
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
                  className="rounded border border-zinc-400 bg-white px-2.5 py-1"
                >
                  Add as separate item
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDuplicate(null)}
                  className="px-2 py-1 underline"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {pendingBatchDuplicates.length > 0 && (
            <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <p>
                Already in your list (not overwritten):{" "}
                {pendingBatchDuplicates.join(", ")}.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleAddBatchDuplicates}
                  className="rounded border border-zinc-400 bg-white px-2.5 py-1"
                >
                  Add duplicate(s) anyway
                </button>
                <button
                  type="button"
                  onClick={() => setPendingBatchDuplicates([])}
                  className="px-2 py-1 underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      <section className="space-y-4 rounded-lg border border-[#E7DFD3] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              Your ingredient list ({rows.length})
            </h2>
            <p className="text-xs text-[#5C554C]">
              {activeScan
                ? `Active record: ${
                    activeScan.image_storage_path ? "Photo scan" : "Manual list"
                  } · Status: ${activeScan.status}`
                : "Manual list (not yet saved)"}
            </p>
          </div>
          {(rows.length > 0 || activeScan) && (
            <button
              type="button"
              onClick={handleStartNew}
              className="rounded border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1F1D1A] hover:border-[#C2592B]"
            >
              Clear &amp; start new
            </button>
          )}
        </div>

        {rows.length === 0 ? (
          <p className="rounded border border-dashed border-[#E7DFD3] bg-[#FAF7F2] p-4 text-sm text-[#5C554C]">
            No ingredients added yet. Upload a photo or add ingredients manually
            above to build your confirmed list.
          </p>
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.key}
                className="grid grid-cols-1 gap-2 rounded border border-[#E7DFD3] bg-[#FAF7F2] p-3 sm:grid-cols-12 sm:items-center"
              >
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => updateRow(row.key, { name: e.target.value })}
                  placeholder="Ingredient name"
                  aria-label="Ingredient name"
                  className="rounded border border-[#E7DFD3] bg-white px-2.5 py-1.5 text-sm sm:col-span-5"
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
                  className="rounded border border-[#E7DFD3] bg-white px-2.5 py-1.5 text-sm sm:col-span-2"
                />
                <input
                  type="text"
                  value={row.unit}
                  onChange={(e) => updateRow(row.key, { unit: e.target.value })}
                  placeholder="Unit (e.g. g, pcs)"
                  aria-label="Unit"
                  className="rounded border border-[#E7DFD3] bg-white px-2.5 py-1.5 text-sm sm:col-span-3"
                />
                <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                  <span className="text-xs text-[#5C554C]">
                    {row.confidence != null
                      ? `${Math.round(row.confidence * 100)}%`
                      : "Manual"}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    className="text-xs text-red-700 underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={confirming || generating || rows.length === 0}
            className="rounded border border-[#C2592B] bg-white px-4 py-2 text-sm font-medium text-[#C2592B] hover:bg-[#FAF7F2] disabled:opacity-50"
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
            className="rounded bg-[#C2592B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A6471E] disabled:opacity-50"
          >
            {generating ? "Generating 3 recipes..." : "Generate 3 Recipes"}
          </button>
          {activeScan?.status === "confirmed" && !hasUnsavedEdits ? (
            <span className="text-xs text-emerald-700">
              Confirmed ({activeScan.confirmed_ingredients?.length ?? 0} saved)
            </span>
          ) : (
            rows.length > 0 && (
              <span className="text-xs text-[#5C554C]">
                Confirm your list to enable recipe generation.
              </span>
            )
          )}
        </div>
      </section>

      {generatedRecipes.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#1F1D1A]">
                Choose a Recipe ({generatedRecipes.length} Options)
              </h2>
              <p className="text-xs text-[#5C554C]">
                Click any card to view full ingredients, step-by-step
                instructions, and nutrition details.
              </p>
            </div>
            <Link
              href="/recipes"
              className="text-xs font-medium text-[#C2592B] underline hover:text-[#A6471E]"
            >
              View all in My Recipes
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {generatedRecipes.map((recipe) => {
              const totalMinutes =
                (recipe.prep_time_minutes ?? 0) +
                (recipe.cook_time_minutes ?? 0);
              const calories =
                recipe.nutrition_per_serving?.calories_kcal != null
                  ? `${Math.round(recipe.nutrition_per_serving.calories_kcal)} kcal / serving`
                  : "Calories unavailable";

              return (
                <article
                  key={recipe.id}
                  className="flex flex-col justify-between rounded-lg border border-[#E7DFD3] bg-white shadow-sm transition-colors hover:border-[#C2592B]"
                >
                  <Link
                    href={`/recipes/${recipe.id}`}
                    className="block flex-1 space-y-3 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold leading-snug text-[#1F1D1A]">
                        {recipe.title}
                      </h3>
                      {recipe.difficulty && (
                        <span className="shrink-0 rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-medium capitalize text-[#92400E]">
                          {recipe.difficulty}
                        </span>
                      )}
                    </div>

                    {recipe.description && (
                      <p className="line-clamp-3 text-sm text-[#5C554C]">
                        {recipe.description}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5C554C]">
                      <span>
                        {totalMinutes > 0
                          ? `${totalMinutes} min`
                          : "Time varies"}
                      </span>
                      <span>&bull;</span>
                      <span>{calories}</span>
                    </div>
                  </Link>

                  <div className="flex items-center justify-between border-t border-[#E7DFD3] px-4 py-2.5">
                    <Link
                      href={`/recipes/${recipe.id}`}
                      className="text-xs font-medium text-[#C2592B] hover:underline"
                    >
                      Open recipe &rarr;
                    </Link>
                    <button
                      type="button"
                      disabled={pinningId === recipe.id}
                      onClick={() => handleTogglePinRecipe(recipe)}
                      className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                        recipe.is_favorite
                          ? "border-amber-300 bg-[#FEF3C7] text-[#92400E]"
                          : "border-[#E7DFD3] bg-white text-[#1F1D1A] hover:bg-[#FAF7F2]"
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

      {!loadingHistory && recentScans.length > 0 && (
        <section className="space-y-2 rounded-lg border border-[#E7DFD3] bg-white p-4 text-sm">
          <h3 className="font-medium">Recent ingredient lists</h3>
          <ul className="space-y-1">
            {recentScans.map((scan) => (
              <li
                key={scan.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="text-[#5C554C]">
                  {new Date(scan.created_at).toLocaleString()} ·{" "}
                  {scan.image_storage_path ? "Photo" : "Manual"} ·{" "}
                  {scan.status} ·{" "}
                  {
                    (scan.confirmed_ingredients ?? scan.detected_ingredients)
                      .length
                  }{" "}
                  ingredient(s)
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectRecent(scan.id)}
                  className="font-medium text-[#C2592B] underline"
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
