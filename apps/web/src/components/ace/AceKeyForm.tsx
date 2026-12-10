import type { AceConnectionFailure } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useId, useState } from "react";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { changeAceKey } from "./aceConnection";

export function useAceConnectionMessages() {
  const gt = useGT();
  return {
    configuration: gt`Add ACE_API_URL to ace.env in the T3 Code data folder (~/.t3/userdata), or set it in the app’s launch environment.`,
    "needs-key": gt`Enter an ACE personal API key to connect.`,
    "invalid-key": gt`Enter a valid ACE personal API key.`,
    unauthorized: gt`ACE rejected these credentials. Check your personal key or ask your administrator to verify the gateway key.`,
    forbidden: gt`ACE denied access. Check your workspace access or ask your administrator to verify the gateway key.`,
    "not-found": gt`ACE could not find this ticket or resource.`,
    unavailable: gt`ACE could not be reached. Check your connection and try again.`,
    timeout: gt`ACE took too long to respond. Try again.`,
    "invalid-response": gt`ACE returned a response the desktop app could not read.`,
    "secure-storage": gt`Unlock or enable your system’s credential store, then try again.`,
    storage: gt`Couldn’t access the API key stored on this device. Check local storage and try again.`,
  } satisfies Record<AceConnectionFailure["reason"], string>;
}

export function AceKeyForm({
  mode,
  onSaved,
  onCancel,
}: {
  readonly mode: "connect" | "replace";
  readonly onSaved?: () => void;
  readonly onCancel?: () => void;
}) {
  const gt = useGT();
  const messages = useAceConnectionMessages();
  const inputId = useId();
  const errorId = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AceConnectionFailure["reason"] | null>(null);

  return (
    <form
      className="max-w-sm space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        const form = event.currentTarget;
        const key = new FormData(form).get("ace-key");
        if (typeof key !== "string") return;
        setError(null);
        setSaving(true);
        const result = await changeAceKey(() => window.desktopBridge!.saveAceKey!(key));
        setSaving(false);
        if (result.state === "error") {
          setError(result.reason);
          return;
        }
        form.reset();
        onSaved?.();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={inputId}>
          <T>ACE personal API key</T>
        </Label>
        <Input
          id={inputId}
          type="password"
          name="ace-key"
          autoComplete="off"
          spellCheck={false}
          required
          disabled={saving}
          aria-invalid={error === "invalid-key" || error === "unauthorized" || undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {messages[error]}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={saving}>
          {saving
            ? gt`Checking key…`
            : mode === "connect"
              ? gt`Connect and save`
              : gt`Save new key`}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
            <T>Cancel</T>
          </Button>
        )}
      </div>
    </form>
  );
}
