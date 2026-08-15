"use strict";

(() => {
    const MCore = window.MCore;

    if (!MCore) {
        throw new Error("M-Core runtime is unavailable.");
    }

    const config = Object.freeze({
        storageKey: "msystem.mcore",
        backupKey: "msystem.mcore.backup",
        recoveryPrefix: "msystem.mcore.recovery.",
        schemaVersion: 1
    });

    const state = {
        document: null,
        recovered: false,
        recoverySource: null,
        recoveryKey: null
    };

    function isPlainObject(value) {
        if (value === null || typeof value !== "object") {
            return false;
        }

        const prototype = Object.getPrototypeOf(value);

        return (
            prototype === Object.prototype ||
            prototype === null
        );
    }

    function assertSerializable(
        value,
        path = "$",
        seen = new WeakSet()
    ) {
        if (value === null) {
            return;
        }

        const type = typeof value;

        if (
            type === "string" ||
            type === "boolean"
        ) {
            return;
        }

        if (type === "number") {
            if (!Number.isFinite(value)) {
                throw new TypeError(
                    `Non-finite number at "${path}".`
                );
            }

            return;
        }

        if (
            type === "undefined" ||
            type === "function" ||
            type === "symbol" ||
            type === "bigint"
        ) {
            throw new TypeError(
                `Unsupported value at "${path}".`
            );
        }

        if (seen.has(value)) {
            throw new TypeError(
                `Circular reference at "${path}".`
            );
        }

        seen.add(value);

        if (Array.isArray(value)) {
            value.forEach((entry, index) => {
                assertSerializable(
                    entry,
                    `${path}[${index}]`,
                    seen
                );
            });

            seen.delete(value);
            return;
        }

        if (!isPlainObject(value)) {
            throw new TypeError(
                `Unsupported object type at "${path}".`
            );
        }

        for (const [key, entry] of Object.entries(value)) {
            assertSerializable(
                entry,
                `${path}.${key}`,
                seen
            );
        }

        seen.delete(value);
    }

    function copy(value) {
        if (value === undefined) {
            return undefined;
        }

        return JSON.parse(
            JSON.stringify(value)
        );
    }

    function validateScopeName(name) {
        if (
            typeof name !== "string" ||
            !/^[a-z][a-z0-9.-]*$/.test(name)
        ) {
            throw new TypeError(
                `Invalid storage scope: "${name}".`
            );
        }
    }

    function validateEntryKey(key) {
        if (
            typeof key !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(key)
        ) {
            throw new TypeError(
                `Invalid storage key: "${key}".`
            );
        }
    }

    function createDocument() {
        return {
            schemaVersion: config.schemaVersion,
            updatedAt: new Date().toISOString(),
            data: {}
        };
    }

    function validateDocument(document) {
        if (!isPlainObject(document)) {
            throw new TypeError(
                "Storage document must be an object."
            );
        }

        if (
            document.schemaVersion !==
            config.schemaVersion
        ) {
            throw new Error(
                `Unsupported storage schema version "${document.schemaVersion}".`
            );
        }

        if (
            typeof document.updatedAt !== "string" ||
            Number.isNaN(
                Date.parse(document.updatedAt)
            )
        ) {
            throw new TypeError(
                "Storage document has an invalid timestamp."
            );
        }

        if (!isPlainObject(document.data)) {
            throw new TypeError(
                "Storage document data must be an object."
            );
        }

        for (const [scopeName, scope] of Object.entries(
            document.data
        )) {
            validateScopeName(scopeName);

            if (!isPlainObject(scope)) {
                throw new TypeError(
                    `Storage scope "${scopeName}" must be an object.`
                );
            }

            for (const [key, value] of Object.entries(scope)) {
                validateEntryKey(key);

                assertSerializable(
                    value,
                    `${scopeName}.${key}`
                );
            }
        }

        return document;
    }

    function parseDocument(raw) {
        const document = JSON.parse(raw);

        return validateDocument(document);
    }

    function ensureInitialized() {
        if (!state.document) {
            throw new Error(
                "Storage service has not been initialized."
            );
        }
    }

    function preserveCorruptData(raw) {
        const recoveryKey =
            `${config.recoveryPrefix}${Date.now()}`;

        try {
            localStorage.setItem(
                recoveryKey,
                raw
            );

            state.recoveryKey = recoveryKey;

            return recoveryKey;
        } catch (error) {
            console.warn(
                "M-Core could not preserve corrupt storage data.",
                error
            );

            return null;
        }
    }

    function updateBackup() {
        const current = localStorage.getItem(
            config.storageKey
        );

        if (current === null) {
            return;
        }

        try {
            localStorage.setItem(
                config.backupKey,
                current
            );
        } catch (error) {
            console.warn(
                "M-Core could not update the storage backup.",
                error
            );
        }
    }

    function persist(
        document,
        { backup = true } = {}
    ) {
        validateDocument(document);

        const nextDocument = copy(document);

        nextDocument.updatedAt =
            new Date().toISOString();

        const serialized =
            JSON.stringify(nextDocument);

        if (backup) {
            updateBackup();
        }

        localStorage.setItem(
            config.storageKey,
            serialized
        );

        state.document = nextDocument;

        return copy(nextDocument);
    }

    function createBackup() {
        ensureInitialized();

        localStorage.setItem(
            config.backupKey,
            JSON.stringify(state.document)
        );

        return true;
    }

    function recoverFromBackup() {
        const raw = localStorage.getItem(
            config.backupKey
        );

        if (raw === null) {
            return false;
        }

        const document = parseDocument(raw);

        persist(document, {
            backup: false
        });

        state.recovered = true;
        state.recoverySource = "backup";

        return true;
    }

    function initialize() {
        let raw;

        try {
            raw = localStorage.getItem(
                config.storageKey
            );
        } catch (error) {
            throw new Error(
                `Storage is unavailable: ${error.message}`
            );
        }

        if (raw === null) {
            state.document = createDocument();

            persist(state.document, {
                backup: false
            });

            return;
        }

        try {
            state.document = parseDocument(raw);
        } catch (error) {
            preserveCorruptData(raw);

            console.warn(
                "M-Core detected invalid storage data. Recovery will be attempted.",
                error
            );

            try {
                if (recoverFromBackup()) {
                    return;
                }
            } catch (backupError) {
                console.warn(
                    "M-Core storage backup could not be restored.",
                    backupError
                );
            }

            state.document = createDocument();
            state.recovered = true;
            state.recoverySource = "reset";

            persist(state.document, {
                backup: false
            });
        }
    }

    function getScopeData(scopeName) {
        ensureInitialized();

        return state.document.data[scopeName] ?? null;
    }

    function createScope(scopeName) {
        validateScopeName(scopeName);

        return Object.freeze({
            get(key, fallback = null) {
                validateEntryKey(key);

                const scope =
                    getScopeData(scopeName);

                if (
                    !scope ||
                    !Object.hasOwn(scope, key)
                ) {
                    return copy(fallback);
                }

                return copy(scope[key]);
            },

            set(key, value) {
                validateEntryKey(key);
                assertSerializable(value);

                const nextDocument =
                    copy(state.document);

                if (
                    !isPlainObject(
                        nextDocument.data[scopeName]
                    )
                ) {
                    nextDocument.data[scopeName] = {};
                }

                nextDocument.data[scopeName][key] =
                    copy(value);

                persist(nextDocument);

                return copy(value);
            },

            has(key) {
                validateEntryKey(key);

                const scope =
                    getScopeData(scopeName);

                return Boolean(
                    scope &&
                    Object.hasOwn(scope, key)
                );
            },

            remove(key) {
                validateEntryKey(key);

                const scope =
                    getScopeData(scopeName);

                if (
                    !scope ||
                    !Object.hasOwn(scope, key)
                ) {
                    return false;
                }

                const nextDocument =
                    copy(state.document);

                delete nextDocument
                    .data[scopeName][key];

                if (
                    Object.keys(
                        nextDocument.data[scopeName]
                    ).length === 0
                ) {
                    delete nextDocument.data[scopeName];
                }

                persist(nextDocument);

                return true;
            },

            keys() {
                const scope =
                    getScopeData(scopeName);

                return scope
                    ? Object.keys(scope)
                    : [];
            },

            all() {
                const scope =
                    getScopeData(scopeName);

                return copy(scope ?? {});
            },

            clear() {
                const scope =
                    getScopeData(scopeName);

                if (!scope) {
                    return false;
                }

                const nextDocument =
                    copy(state.document);

                delete nextDocument.data[scopeName];

                persist(nextDocument);

                return true;
            }
        });
    }

    function exportData() {
        ensureInitialized();

        return JSON.stringify(
            state.document,
            null,
            2
        );
    }

    function importData(source) {
        ensureInitialized();

        const document =
            typeof source === "string"
                ? parseDocument(source)
                : validateDocument(copy(source));

        createBackup();

        persist(document, {
            backup: false
        });

        state.recovered = false;
        state.recoverySource = null;
        state.recoveryKey = null;

        return true;
    }

    function reset() {
        ensureInitialized();

        createBackup();

        persist(
            createDocument(),
            {
                backup: false
            }
        );

        state.recovered = false;
        state.recoverySource = null;
        state.recoveryKey = null;

        return true;
    }

    function snapshot() {
        ensureInitialized();

        return copy(state.document);
    }

    function getMetadata() {
        ensureInitialized();

        return Object.freeze({
            schemaVersion:
                state.document.schemaVersion,

            updatedAt:
                state.document.updatedAt,

            scopes:
                Object.keys(
                    state.document.data
                ).length,

            recovered:
                state.recovered,

            recoverySource:
                state.recoverySource,

            recoveryKey:
                state.recoveryKey
        });
    }

    const storage = Object.freeze({
        scope: createScope,
        snapshot,
        exportData,
        importData,
        createBackup,
        recoverFromBackup,
        reset,
        getMetadata,

        config
    });

    MCore.services.register(
        "storage",
        storage
    );

    MCore.registerInitializer({
        name: "storage",
        priority: 50,
        initialize
    });
})();