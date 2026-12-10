import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ElectronSafeStorage from "../electron/ElectronSafeStorage.ts";
import * as DesktopAceWorkspaces from "./DesktopAceWorkspaces.ts";
import * as DesktopConfig from "./DesktopConfig.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";

const layerSafeStorage = Layer.succeed(ElectronSafeStorage.ElectronSafeStorage, {
  isEncryptionAvailable: Effect.succeed(false),
  encryptString: () => Effect.die("unused"),
  decryptString: () => Effect.die("unused"),
  selectedStorageBackend: Effect.succeedNone,
} satisfies ElectronSafeStorage.ElectronSafeStorage["Service"]);

const layer = (baseDir: string) =>
  DesktopAceWorkspaces.layer.pipe(
    Layer.provideMerge(
      DesktopEnvironment.layer({
        dirname: "/repo/apps/desktop/src",
        homeDirectory: baseDir,
        platform: "linux",
        processArch: "x64",
        appVersion: "1.2.3",
        appPath: "/repo",
        isPackaged: true,
        resourcesPath: "/missing/resources",
        runningUnderArm64Translation: false,
      }).pipe(
        Layer.provide(
          Layer.mergeAll(NodeServices.layer, DesktopConfig.layerTest({ T3CODE_HOME: baseDir })),
        ),
      ),
    ),
    Layer.provide(Layer.mergeAll(layerSafeStorage, NodeServices.layer)),
  );

describe("DesktopAceWorkspaces", () => {
  it.effect(
    "reads ace.env from the state directory, with the launch environment taking precedence",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const baseDir = yield* fileSystem.makeTempDirectoryScoped({
          prefix: "t3-desktop-ace-test-",
        });
        yield* Effect.gen(function* () {
          const environment = yield* DesktopEnvironment.DesktopEnvironment;
          const ace = yield* DesktopAceWorkspaces.DesktopAceWorkspaces;
          const configured = (env: Record<string, string>) =>
            ace.getConnectionStatus.pipe(
              Effect.map((status) => status.configured),
              Effect.provide(DesktopConfig.layerTest(env)),
            );

          assert.isFalse(yield* configured({}));

          yield* fileSystem.makeDirectory(environment.stateDir, { recursive: true });
          yield* fileSystem.writeFileString(
            environment.path.join(environment.stateDir, DesktopAceWorkspaces.ACE_ENV_FILE_NAME),
            "ACE_API_URL=https://ace.example.com/api\n",
          );
          // Picked up without rebuilding the service, so edits apply without a restart.
          assert.isTrue(yield* configured({}));
          // A launch-environment value wins over the file, even when it is not usable.
          assert.isFalse(yield* configured({ ACE_API_URL: "http://ace.example.com/api" }));
        }).pipe(Effect.provide(layer(baseDir)));
      }).pipe(Effect.provide(NodeServices.layer)),
  );
});
