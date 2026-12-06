"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require("@firebase/rules-unit-testing");

const PROJECT_ID = "demo-axiabat";
const ADMIN_UID = "test-admin";
const WRITER_UID = "test-writer";
const VIEWER_UID = "test-viewer";
const INACTIVE_UID = "test-inactive";
const CHEF_UID = "test-chef";
const TARGET_ROLE_UID = "test-target-role";
const TARGET_STATUS_UID = "test-target-status";
const TARGET_DELETE_UID = "test-target-delete";
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const firestoreRules = fs.readFileSync(
  path.join(__dirname, "..", "firestore.rules.phase3"),
  "utf8"
);
const storageRules = fs.readFileSync(
  path.join(__dirname, "..", "storage.rules.phase2"),
  "utf8"
);

let testEnv;
let passed = 0;
let failed = 0;

async function check(name, callback) {
  try {
    await callback();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}: ${error.code || error.name || "assertion-failed"}`);
  }
}

async function seedProfiles() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      db.doc(`users/${ADMIN_UID}`).set({
        role: "admin",
        actif: true,
        displayName: "Emulator Admin",
      }),
      db.doc(`users/${WRITER_UID}`).set({
        role: "conducteur",
        actif: true,
        displayName: "Emulator Writer",
      }),
      db.doc(`users/${VIEWER_UID}`).set({
        role: "viewer",
        actif: true,
        displayName: "Emulator Viewer",
      }),
      db.doc(`users/${INACTIVE_UID}`).set({
        role: "conducteur",
        actif: false,
        displayName: "Emulator Inactive",
      }),
      db.doc(`users/${CHEF_UID}`).set({ role: "chef_projet", actif: true, displayName: "Emulator Chef" }),
      db.doc(`users/${TARGET_ROLE_UID}`).set({ role: "viewer", actif: true, displayName: "Target Role" }),
      db.doc(`users/${TARGET_STATUS_UID}`).set({ role: "viewer", actif: true, displayName: "Target Status" }),
      db.doc(`users/${TARGET_DELETE_UID}`).set({ role: "viewer", actif: true, displayName: "Target Delete" }),
    ]);
  });
}

async function main() {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: firestoreRules,
    },
    storage: {
      host: "127.0.0.1",
      port: 9199,
      rules: storageRules,
    },
  });

  try {
    await testEnv.clearFirestore();
    await seedProfiles();

    await check("admin creates another account and matching ACCOUNT_CREATED log in one batch", async () => {
      const db = testEnv.authenticatedContext(ADMIN_UID).firestore();
      const newUid = "test-created-account";
      const batch = db.batch();
      batch.set(db.doc(`users/${newUid}`), {
        displayName: "New Test User",
        email: "new-user@example.test",
        role: "viewer",
        actif: true,
        createdAt: new Date(),
        createdBy: ADMIN_UID,
      });
      batch.set(db.doc("logs_activite/account-created"), {
        uid: ADMIN_UID,
        action: "ACCOUNT_CREATED",
        date: new Date(),
        détail: { targetUid: newUid, role: "viewer" },
      });
      await assertSucceeds(batch.commit());
    });

    await check("signed-in user can read the profile at users/{uid}", async () => {
      const db = testEnv.authenticatedContext(ADMIN_UID).firestore();
      const profile = await db.doc(`users/${ADMIN_UID}`).get();
      assert.equal(profile.exists, true);
      assert.equal(profile.id, ADMIN_UID);
      assert.equal(profile.data().role, "admin");
      assert.equal(typeof profile.data().actif, "boolean");
      assert.equal(profile.data().actif, true);
    });

    await check("viewer cannot read another user's users/{uid} profile", async () => {
      const db = testEnv.authenticatedContext(VIEWER_UID).firestore();
      await assertFails(db.doc(`users/${ADMIN_UID}`).get());
    });

    await check("self-service account creation is denied", async () => {
      const db = testEnv.authenticatedContext("test-self-create").firestore();
      await assertFails(db.doc("users/test-self-create").set({
        displayName: "Self-created",
        email: "self@example.test",
        role: "viewer",
        actif: true,
        createdAt: new Date(),
        createdBy: "test-self-create",
      }));
    });

    await check("a user cannot change their own role", async () => {
      const db = testEnv.authenticatedContext(VIEWER_UID).firestore();
      await assertFails(db.doc(`users/${VIEWER_UID}`).update({ role: "admin" }));
    });

    await check("password fields are denied on profile updates", async () => {
      const db = testEnv.authenticatedContext(ADMIN_UID).firestore();
      await assertFails(
        db.doc(`users/${VIEWER_UID}`).update({ password: "test-value-not-a-real-password" })
      );
    });

    await check("activity logs cannot be edited or deleted", async () => {
      const db = testEnv.authenticatedContext(ADMIN_UID).firestore();
      const log = db.doc("logs_activite/account-created");
      await assertFails(log.update({ action: "tampered" }));
      await assertFails(log.delete());
    });

    await check("active viewer can read but cannot write business data", async () => {
      const db = testEnv.authenticatedContext(VIEWER_UID).firestore();
      await assertSucceeds(db.doc("projects/reader-test").get());
      await assertFails(db.doc("projects/reader-test").set({ test: true }));
    });

    await check("active writer can write business data", async () => {
      const db = testEnv.authenticatedContext(WRITER_UID).firestore();
      await assertSucceeds(db.doc("deadlines/writer-test").set({ test: true }));
    });

    await check("inactive profile cannot read business data", async () => {
      const db = testEnv.authenticatedContext(INACTIVE_UID).firestore();
      await assertFails(db.doc("projects/inactive-test").get());
    });

    await check("active writer uploads an allowed PDF under project_files", async () => {
      const storage = testEnv.authenticatedContext(WRITER_UID).storage();
      const file = storage.ref("project_files/demo-project/pv_reunion/report.pdf");
      await assertSucceeds(file.put(new Uint8Array([1, 2, 3]), {
        contentType: "application/pdf",
      }));
    });

    await check("case-insensitive DWG extension plus allowed MIME is accepted", async () => {
      const storage = testEnv.authenticatedContext(WRITER_UID).storage();
      await assertSucceeds(
        storage.ref("project_files/demo-project/pv_reunion/plan.DWG")
          .put(new Uint8Array([1, 2, 3]), { contentType: "image/vnd.dwg" })
      );
    });

    await check("DXF and ZIP uploads with their matching MIME types are accepted", async () => {
      const storage = testEnv.authenticatedContext(WRITER_UID).storage();
      await assertSucceeds(
        storage.ref("project_files/demo-project/pv_reunion/plan.dxf")
          .put(new Uint8Array([1]), { contentType: "application/dxf" })
      );
      await assertSucceeds(
        storage.ref("project_files/demo-project/pv_reunion/archive.zip")
          .put(new Uint8Array([1]), { contentType: "application/zip" })
      );
    });

    await check("executable extension with generic MIME is rejected", async () => {
      const storage = testEnv.authenticatedContext(WRITER_UID).storage();
      await assertFails(
        storage.ref("project_files/demo-project/pv_reunion/installer.exe")
          .put(new Uint8Array([1]), { contentType: "application/octet-stream" })
      );
    });

    await check("DWG extension with a MIME outside the CAD/archive allowlist is rejected", async () => {
      const storage = testEnv.authenticatedContext(WRITER_UID).storage();
      await assertFails(
        storage.ref("project_files/demo-project/pv_reunion/invalid.dwg")
          .put(new Uint8Array([1]), { contentType: "text/plain" })
      );
    });

    await check("active viewer can read a project file but cannot upload", async () => {
      const viewerStorage = testEnv.authenticatedContext(VIEWER_UID).storage();
      const savedFile = viewerStorage.ref(
        "project_files/demo-project/pv_reunion/report.pdf"
      );
      await assertSucceeds(savedFile.getMetadata());
      await assertFails(
        viewerStorage.ref("project_files/demo-project/pv_reunion/viewer.pdf")
          .put(new Uint8Array([1]), { contentType: "application/pdf" })
      );
      await assertFails(
        viewerStorage.ref("project_files/demo-project/pv_reunion/viewer.zip")
          .put(new Uint8Array([1]), { contentType: "application/zip" })
      );
    });

    await check("inactive profile cannot read project files", async () => {
      const storage = testEnv.authenticatedContext(INACTIVE_UID).storage();
      await assertFails(
        storage.ref("project_files/demo-project/pv_reunion/report.pdf").getMetadata()
      );
    });

    await check("Storage rejects disallowed MIME types and files larger than 25 MiB", async () => {
      const storage = testEnv.authenticatedContext(WRITER_UID).storage();
      await assertFails(
        storage.ref("project_files/demo-project/pv_reunion/readme.txt")
          .put(new Uint8Array([1]), { contentType: "text/plain" })
      );
      await assertFails(
        storage.ref("project_files/demo-project/pv_reunion/too-large.pdf")
          .put(new Uint8Array(MAX_UPLOAD_BYTES + 1024 * 1024), { contentType: "application/pdf" })
      );
    });
    await check("admin changes another account's role with a consistent ROLE_CHANGED log", async () => {
      const db = testEnv.authenticatedContext(ADMIN_UID).firestore();
      const batch = db.batch();
      batch.update(db.doc(`users/${TARGET_ROLE_UID}`), { role: "conducteur", updatedAt: new Date() });
      batch.set(db.doc("logs_activite/role-changed-ok"), {
        uid: ADMIN_UID,
        action: "ROLE_CHANGED",
        date: new Date(),
        détail: { targetUid: TARGET_ROLE_UID, previousRole: "viewer", newRole: "conducteur" },
      });
      await assertSucceeds(batch.commit());
    });

    await check("ROLE_CHANGED logs that do not match the account change are rejected", async () => {
      const db = testEnv.authenticatedContext(ADMIN_UID).firestore();
      const wrongPrevious = db.batch();
      wrongPrevious.update(db.doc(`users/${TARGET_DELETE_UID}`), { role: "conducteur", updatedAt: new Date() });
      wrongPrevious.set(db.doc("logs_activite/role-changed-bad-previous"), {
        uid: ADMIN_UID,
        action: "ROLE_CHANGED",
        date: new Date(),
        détail: { targetUid: TARGET_DELETE_UID, previousRole: "admin", newRole: "conducteur" },
      });
      await assertFails(wrongPrevious.commit());

      await assertFails(db.doc("logs_activite/role-changed-alone").set({
        uid: ADMIN_UID,
        action: "ROLE_CHANGED",
        date: new Date(),
        détail: { targetUid: TARGET_DELETE_UID, previousRole: "viewer", newRole: "admin" },
      }));
    });

    await check("admin deactivates then reactivates an account with matching logs", async () => {
      const db = testEnv.authenticatedContext(ADMIN_UID).firestore();
      const off = db.batch();
      off.update(db.doc(`users/${TARGET_STATUS_UID}`), { actif: false, updatedAt: new Date() });
      off.set(db.doc("logs_activite/status-off"), {
        uid: ADMIN_UID,
        action: "ACCOUNT_DEACTIVATED",
        date: new Date(),
        détail: { targetUid: TARGET_STATUS_UID, actif: false },
      });
      await assertSucceeds(off.commit());

      const on = db.batch();
      on.update(db.doc(`users/${TARGET_STATUS_UID}`), { actif: true, updatedAt: new Date() });
      on.set(db.doc("logs_activite/status-on"), {
        uid: ADMIN_UID,
        action: "ACCOUNT_ACTIVATED",
        date: new Date(),
        détail: { targetUid: TARGET_STATUS_UID, actif: true },
      });
      await assertSucceeds(on.commit());
    });

    await check("only an admin can delete another profile, never their own", async () => {
      const viewerDb = testEnv.authenticatedContext(VIEWER_UID).firestore();
      await assertFails(viewerDb.doc(`users/${TARGET_ROLE_UID}`).delete());
      const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
      await assertFails(adminDb.doc(`users/${ADMIN_UID}`).delete());
      await assertSucceeds(adminDb.doc(`users/${TARGET_DELETE_UID}`).delete());
    });

    await check("unauthenticated access to business data and profiles is denied", async () => {
      const db = testEnv.unauthenticatedContext().firestore();
      await assertFails(db.doc("projects/anon-test").get());
      await assertFails(db.doc("projects/anon-test").set({ test: true }));
      await assertFails(db.doc(`users/${ADMIN_UID}`).get());
    });

    await check("chef_projet writes business data; only admin can list users", async () => {
      const chefDb = testEnv.authenticatedContext(CHEF_UID).firestore();
      await assertSucceeds(chefDb.doc("projects/chef-test").set({ test: true }));
      await assertFails(chefDb.collection("users").get());
      const viewerDb = testEnv.authenticatedContext(VIEWER_UID).firestore();
      await assertFails(viewerDb.collection("users").get());
      const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
      await assertSucceeds(adminDb.collection("users").get());
    });

    const as = (uid) => testEnv.authenticatedContext(uid).firestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc("users/test-noactif").set({ role: "admin", displayName: "No Actif" });
    });

    await check("phase3 conducteur: contributor scope succeeds, manager scope is denied", async () => {
      const db = as(WRITER_UID);
      await assertSucceeds(db.doc("deadlines/c-dead").set({ t: 1 }));
      await assertSucceeds(db.doc("journauxDeChantier/c-journal").set({ t: 1 }));
      await assertSucceeds(db.doc("projets/p-sub/journalDeChantier/j1").set({ t: 1 }));
      await assertSucceeds(db.doc("projets/p-sub/notesCalculDelais/n1").set({ t: 1 }));
      await assertSucceeds(db.doc("articlesProjet/c-ap").set({ t: 1 }));
      await assertSucceeds(db.doc("décomptes/c-dec").set({ t: 1 }));
      await assertSucceeds(db.doc("décomptes/c-dec/ArticlesDecompte/a1").set({ t: 1 }));
      await assertFails(db.doc("projets/p-conducteur").set({ t: 1 }));
      await assertFails(db.doc("projets/p-sub/ArticlesProjet/a1").set({ t: 1 }));
      await assertFails(db.doc("articles/c-art").set({ t: 1 }));
      await assertFails(db.doc("categories/c-cat").set({ t: 1 }));
      await assertFails(db.doc("counters/articles").set({ last: 1 }));
      await assertFails(db.doc("deadlines/c-dead").delete());
    });

    await check("phase3 chef_projet: manager scope succeeds, project deletion is admin-only", async () => {
      const db = as(CHEF_UID);
      await assertSucceeds(db.doc("projets/p-chef").set({ t: 1 }));
      await assertSucceeds(db.doc("projets/p-chef/ArticlesProjet/a1").set({ t: 1 }));
      await assertSucceeds(db.doc("projets/p-chef/tableauxDeBord/t1").set({ t: 1 }));
      await assertSucceeds(db.doc("articles/ch-art").set({ t: 1 }));
      await assertSucceeds(db.doc("categories/ch-cat").set({ t: 1 }));
      await assertSucceeds(db.doc("counters/articles").set({ last: 1 }));
      await assertSucceeds(db.doc("counters/articles").get());
      await assertSucceeds(db.doc("deadlines/c-dead").delete());
      await assertFails(db.doc("projets/p-chef").delete());
      await assertFails(db.doc("articles/ch-art").delete());
    });

    await check("phase3 admin can delete projects and articles", async () => {
      const db = as(ADMIN_UID);
      await assertSucceeds(db.doc("projets/p-chef").delete());
      await assertSucceeds(db.doc("articles/ch-art").delete());
    });

    await check("phase3 viewer reads business data but cannot write or read counters", async () => {
      const db = as(VIEWER_UID);
      await assertSucceeds(db.doc("projets/p-sub").get());
      await assertSucceeds(db.doc("articles/ch-art").get());
      await assertSucceeds(db.doc("deadlines/c-dead").get());
      await assertSucceeds(db.doc("décomptes/c-dec").get());
      await assertSucceeds(db.doc("journauxDeChantier/c-journal").get());
      await assertFails(db.doc("deadlines/v-dead").set({ t: 1 }));
      await assertFails(db.doc("journauxDeChantier/v-j").set({ t: 1 }));
      await assertFails(db.doc("décomptes/v-d").set({ t: 1 }));
      await assertFails(db.doc("projets/v-p").set({ t: 1 }));
      await assertFails(db.doc("articles/v-a").set({ t: 1 }));
      await assertFails(db.doc("counters/articles").get());
    });

    await check("phase3 inactive profile and profile without actif are denied", async () => {
      const inactive = as(INACTIVE_UID);
      await assertFails(inactive.doc("articles/ch-art").get());
      await assertFails(inactive.doc("deadlines/c-dead").get());
      const noActif = as("test-noactif");
      await assertFails(noActif.doc("projets/p-sub").get());
      await assertFails(noActif.collection("users").get());
      await assertFails(noActif.doc("users/test-new").set({
        displayName: "X", email: "x@example.test", role: "viewer",
        actif: true, createdAt: new Date(), createdBy: "test-noactif",
      }));
    });

    await check("phase3 anonymous cannot read or write any business collection", async () => {
      const db = testEnv.unauthenticatedContext().firestore();
      await assertFails(db.doc("articles/ch-art").get());
      await assertFails(db.doc("deadlines/c-dead").get());
      await assertFails(db.doc("décomptes/c-dec").get());
      await assertFails(db.doc("counters/articles").get());
      await assertFails(db.doc("deadlines/anon").set({ t: 1 }));
    });

    await check("phase3 default deny: uncovered collections are refused even for admin", async () => {
      const db = as(ADMIN_UID);
      await assertFails(db.doc("projectArticles/x").set({ t: 1 }));
      await assertFails(db.doc("articlesProjets/x").set({ t: 1 }));
      await assertFails(db.doc("ArticlesDecompte/x").set({ t: 1 }));
      await assertFails(db.doc("projectArticles/x").get());
    });

    await check("phase3 activity log: only admin reads; non-admin cannot forge entries", async () => {
      const forged = {
        uid: CHEF_UID,
        action: "ACCOUNT_CREATED",
        date: new Date(),
        détail: { targetUid: "someone", role: "admin" },
      };
      await assertFails(as(CHEF_UID).doc("logs_activite/forged-chef").set(forged));
      await assertFails(as(VIEWER_UID).doc("logs_activite/forged-viewer").set({ ...forged, uid: VIEWER_UID }));
      await assertFails(as(VIEWER_UID).collection("logs_activite").get());
      await assertSucceeds(as(ADMIN_UID).collection("logs_activite").get());
    });

  } finally {
    await testEnv.cleanup();
  }

  console.log(`Rules emulator tests: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  // Print only a stable error code, never request or profile values.
  const code = typeof error.code === "string" ? error.code : error.name || "unknown-error";
  console.error(`Rules emulator tests stopped (${code}).`);
  process.exitCode = 1;
});
