import type { AceConnectionFailure } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { useEnvironmentQuery } from "~/state/query";
import { SettingsRow } from "../settings/settingsLayout";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { AceKeyForm, useAceConnectionMessages } from "./AceKeyForm";
import { aceConnectionStatusQuery, aceConnectionVersionAtom, changeAceKey } from "./aceConnection";

export function AceConnectionSettings() {
  const gt = useGT();
  const messages = useAceConnectionMessages();
  const version = useAtomValue(aceConnectionVersionAtom);
  const connection = useEnvironmentQuery(aceConnectionStatusQuery(version));
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<AceConnectionFailure["reason"] | null>(null);
  const status = connection.data?.state === "ready" ? connection.data : null;
  const error =
    connection.data?.state === "error"
      ? connection.data.reason
      : connection.error
        ? "storage"
        : null;

  return (
    <SettingsRow
      id="ace-workspaces"
      title={gt`ACE workspaces`}
      description={
        status?.keyMatchesEndpoint
          ? gt`A personal API key is saved on this device.`
          : status?.configured && status.hasSavedKey
            ? gt`The ACE API URL changed. Enter a key for the current URL.`
            : gt`Manage the personal API key used by the ticket board on this device.`
      }
      control={
        <div className="flex flex-wrap items-center gap-2">
          {status?.configured && !editing && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              {status.keyMatchesEndpoint ? gt`Replace API key` : gt`Set up ACE`}
            </Button>
          )}
          {(status?.hasSavedKey || error === "storage") && !editing && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRemoveError(null);
                setConfirming(true);
              }}
            >
              <T>Remove API key</T>
            </Button>
          )}
        </div>
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {messages[error]}
        </p>
      ) : status && !status.configured ? (
        <p className="text-sm text-muted-foreground">{messages.configuration}</p>
      ) : null}
      {status?.configured && editing && (
        <AceKeyForm
          mode={status.keyMatchesEndpoint ? "replace" : "connect"}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      )}
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!removing) setConfirming(open);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T>Remove ACE API key?</T>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <T>The ticket board on this device will ask you to connect again.</T>
            </AlertDialogDescription>
            {removeError ? (
              <p role="alert" className="text-sm text-destructive">
                {messages[removeError]}
              </p>
            ) : null}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />} disabled={removing}>
              <T>Cancel</T>
            </AlertDialogClose>
            <Button
              variant="destructive"
              disabled={removing}
              onClick={async () => {
                setRemoveError(null);
                setRemoving(true);
                const result = await changeAceKey(() => window.desktopBridge!.removeAceKey!());
                setRemoving(false);
                if (result.state === "error") setRemoveError(result.reason);
                else setConfirming(false);
              }}
            >
              <T>Remove API key</T>
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </SettingsRow>
  );
}
