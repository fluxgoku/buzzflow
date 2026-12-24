"use client";

import { useState } from "react";
import { Modal } from "@/components/shared/modal";
import { RECIPE_ACTIONS, RECIPE_CONDITIONS, RECIPE_TRIGGERS } from "../services";
import type { AutomationCategory, RecipeDraft } from "../types";

interface RecipeBuilderModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (draft: RecipeDraft) => void;
}

export function RecipeBuilderModal({
  open,
  onClose,
  onCreate,
}: RecipeBuilderModalProps) {
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState(RECIPE_TRIGGERS[0].label);
  const [condition, setCondition] = useState(RECIPE_CONDITIONS[0]);
  const [action, setAction] = useState(RECIPE_ACTIONS[0]);

  const selectedTrigger =
    RECIPE_TRIGGERS.find((t) => t.label === trigger) ?? RECIPE_TRIGGERS[0];

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) return;

    onCreate({
      name: name.trim(),
      category: selectedTrigger.category as AutomationCategory,
      trigger,
      condition,
      action,
    });
    setName("");
    setTrigger(RECIPE_TRIGGERS[0].label);
    setCondition(RECIPE_CONDITIONS[0]);
    setAction(RECIPE_ACTIONS[0]);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Recipe Builder"
      title="Create Custom Automation"
      subtitle="Build a simple WHEN → IF → THEN workflow rule in seconds."
      maxWidthClassName="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="recipe-name" className="mb-2 block text-xs font-semibold">
            Rule Name
          </label>
          <input
            id="recipe-name"
            required
            type="text"
            placeholder="e.g. High-Value Overdue Follow-Up"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
          />
        </div>

        <div className="space-y-3 rounded-2xl border border-border bg-surface-subtle p-4">
          <div>
            <label
              htmlFor="recipe-trigger"
              className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent"
            >
              <span>1. WHEN (Trigger)</span>
            </label>
            <select
              id="recipe-trigger"
              value={trigger}
              onChange={(event) => setTrigger(event.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              {RECIPE_TRIGGERS.map((item) => (
                <option key={item.label} value={item.label}>
                  {item.label} ({item.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="recipe-condition"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-info-fg"
            >
              2. IF (Condition)
            </label>
            <select
              id="recipe-condition"
              value={condition}
              onChange={(event) => setCondition(event.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              {RECIPE_CONDITIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="recipe-action"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-success-fg"
            >
              3. THEN (Action)
            </label>
            <select
              id="recipe-action"
              value={action}
              onChange={(event) => setAction(event.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              {RECIPE_ACTIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-accent-soft-border bg-accent-soft p-3.5 text-xs leading-5 text-foreground">
          <strong className="text-accent">Summary:</strong> {trigger}, if{" "}
          <strong>{condition.toLowerCase()}</strong>, then{" "}
          <strong>{action.toLowerCase()}</strong>.
        </div>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-border bg-surface py-3 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover"
          >
            Create Rule
          </button>
        </div>
      </form>
    </Modal>
  );
}
