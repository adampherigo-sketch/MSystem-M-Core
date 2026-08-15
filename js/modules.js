"use strict";

(() => {
    const MCore = window.MCore;

    if (!MCore) {
        throw new Error("M-Core runtime is unavailable.");
    }

    const MODULE_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
    const VIEW_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
    const VERSION_PATTERN =
        /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

    const records = new Map();

    const state = {
        initialized: false,
        initializing: false,
        preferences: {}
    };

    const storageScopeName = "core.modules";
    const enabledStateKey = "enabled";

    function getEvents() {
        const events = MCore.services.get("events");

        if (!events) {
            throw new Error(
                "Module registry requires the event service."
            );
        }

        return events;
    }

    function getStorage() {
        const storage = MCore.services.get("storage");

        if (!storage) {
            throw new Error(
                "Module registry requires the storage service."
            );
        }

        return storage.scope(storageScopeName);
    }

    function getSettings() {
        const settings = MCore.services.get("settings");

        if (!settings) {
            throw new Error(
                "Module registry requires the settings service."
            );
        }

        return settings;
    }

    function publish(type, detail = null) {
        return getEvents().emit(
            type,
            detail,
            { source: "core" }
        );
    }

    function validateModuleId(id) {
        if (
            typeof id !== "string" ||
            !MODULE_ID_PATTERN.test(id)
        ) {
            throw new TypeError(
                `Invalid module id: "${id}".`
            );
        }
    }

    function validateViewId(id) {
        if (
            typeof id !== "string" ||
            !VIEW_ID_PATTERN.test(id)
        ) {
            throw new TypeError(
                `Invalid module view id: "${id}".`
            );
        }
    }

    function validateVersion(version) {
        if (
            typeof version !== "string" ||
            !VERSION_PATTERN.test(version)
        ) {
            throw new TypeError(
                `Invalid module version: "${version}".`
            );
        }
    }

    function normalizeDependencies(dependencies = []) {
        if (!Array.isArray(dependencies)) {
            throw new TypeError(
                "Module dependencies must be an array."
            );
        }

        const normalized = [];

        for (const dependency of dependencies) {
            validateModuleId(dependency);

            if (!normalized.includes(dependency)) {
                normalized.push(dependency);
            }
        }

        return normalized;
    }

    function normalizeViews(views = []) {
        if (!Array.isArray(views)) {
            throw new TypeError(
                "Module views must be an array."
            );
        }

        const normalized = [];
        const ids = new Set();

        for (const view of views) {
            if (
                !view ||
                typeof view !== "object" ||
                Array.isArray(view)
            ) {
                throw new TypeError(
                    "Module view definitions must be objects."
                );
            }

            const {
                id,
                label,
                order = 100,
                render
            } = view;

            validateViewId(id);

            if (ids.has(id)) {
                throw new Error(
                    `Duplicate module view id: "${id}".`
                );
            }

            if (
                typeof label !== "string" ||
                !label.trim()
            ) {
                throw new TypeError(
                    `Module view "${id}" requires a label.`
                );
            }

            if (!Number.isInteger(order)) {
                throw new TypeError(
                    `Module view "${id}" requires an integer order.`
                );
            }

            if (typeof render !== "function") {
                throw new TypeError(
                    `Module view "${id}" requires a render function.`
                );
            }

            ids.add(id);

            normalized.push(
                Object.freeze({
                    id,
                    label: label.trim(),
                    order,
                    render
                })
            );
        }

        return normalized;
    }

    function normalizeDefinition(definition) {
        if (
            !definition ||
            typeof definition !== "object" ||
            Array.isArray(definition)
        ) {
            throw new TypeError(
                "Module registration requires a definition object."
            );
        }

        const {
            id,
            name,
            version,
            description = "",
            dependencies = [],
            views = [],
            enabledByDefault = false,
            initialize,
            dispose = null
        } = definition;

        validateModuleId(id);
        validateVersion(version);

        if (
            typeof name !== "string" ||
            !name.trim()
        ) {
            throw new TypeError(
                `Module "${id}" requires a name.`
            );
        }

        if (typeof description !== "string") {
            throw new TypeError(
                `Module "${id}" has an invalid description.`
            );
        }

        if (typeof enabledByDefault !== "boolean") {
            throw new TypeError(
                `Module "${id}" has an invalid default state.`
            );
        }

        if (typeof initialize !== "function") {
            throw new TypeError(
                `Module "${id}" requires an initialize function.`
            );
        }

        if (
            dispose !== null &&
            typeof dispose !== "function"
        ) {
            throw new TypeError(
                `Module "${id}" has an invalid dispose function.`
            );
        }

        const normalizedDependencies =
            normalizeDependencies(dependencies);

        if (normalizedDependencies.includes(id)) {
            throw new Error(
                `Module "${id}" cannot depend on itself.`
            );
        }

        return Object.freeze({
            id,
            name: name.trim(),
            version,
            description: description.trim(),

            dependencies: Object.freeze(
                normalizedDependencies
            ),

            views: Object.freeze(
                normalizeViews(views)
            ),

            enabledByDefault,
            initialize,
            dispose
        });
    }

    function requireRecord(id) {
        validateModuleId(id);

        const record = records.get(id);

        if (!record) {
            throw new Error(
                `Module "${id}" is not registered.`
            );
        }

        return record;
    }

    function getPublicModule(record) {
        return Object.freeze({
            id: record.definition.id,
            name: record.definition.name,
            version: record.definition.version,
            description:
                record.definition.description,

            dependencies: Object.freeze([
                ...record.definition.dependencies
            ]),

            views: Object.freeze(
                record.definition.views.map(
                    view =>
                        Object.freeze({
                            id: view.id,
                            label: view.label,
                            order: view.order
                        })
                )
            ),

            enabled: record.enabled,
            status: record.status,
            error: record.error
        });
    }

    function loadPreferences() {
        const stored = getStorage().get(
            enabledStateKey,
            {}
        );

        if (
            !stored ||
            typeof stored !== "object" ||
            Array.isArray(stored)
        ) {
            console.warn(
                "M-Core ignored invalid module preferences."
            );

            return {};
        }

        const preferences = {};

        for (
            const [id, enabled]
            of Object.entries(stored)
        ) {
            if (
                MODULE_ID_PATTERN.test(id) &&
                typeof enabled === "boolean"
            ) {
                preferences[id] = enabled;
            }
        }

        return preferences;
    }

    function persistPreferences() {
        const enabled = {};

        for (const [id, record] of records) {
            enabled[id] = record.enabled;
        }

        state.preferences = enabled;

        getStorage().set(
            enabledStateKey,
            enabled
        );
    }

    function applyPreferences() {
        state.preferences = loadPreferences();

        for (const [id, record] of records) {
            if (
                Object.hasOwn(
                    state.preferences,
                    id
                )
            ) {
                record.enabled =
                    state.preferences[id];
            } else {
                record.enabled =
                    record.definition.enabledByDefault;
            }

            record.status =
                record.enabled
                    ? "registered"
                    : "disabled";

            record.error = null;
        }

        persistPreferences();
    }

    function resolveInitializationOrder() {
        const ordered = [];
        const visited = new Set();
        const visiting = new Set();

        function visit(record) {
            const id = record.definition.id;

            if (
                !record.enabled ||
                visited.has(id)
            ) {
                return;
            }

            if (visiting.has(id)) {
                throw new Error(
                    `Circular module dependency detected at "${id}".`
                );
            }

            visiting.add(id);

            for (
                const dependencyId
                of record.definition.dependencies
            ) {
                const dependency =
                    records.get(dependencyId);

                if (!dependency) {
                    throw new Error(
                        `Module "${id}" requires unregistered module "${dependencyId}".`
                    );
                }

                if (!dependency.enabled) {
                    throw new Error(
                        `Module "${id}" requires disabled module "${dependencyId}".`
                    );
                }

                visit(dependency);
            }

            visiting.delete(id);
            visited.add(id);
            ordered.push(record);
        }

        for (const record of records.values()) {
            visit(record);
        }

        return ordered;
    }

    function createModuleContext(record) {
        const definition = record.definition;
        const events = getEvents();
        const settings = getSettings();

        const moduleStorage =
            MCore.services
                .get("storage")
                .scope(`module.${definition.id}`);

        const moduleSettings =
            settings.namespace(
                definition.id
            );

        const serviceAccess = Object.freeze({
            get(name) {
                return MCore.services.get(name);
            },

            has(name) {
                return MCore.services.has(name);
            }
        });

        const eventAccess = Object.freeze({
            on: events.on,
            once: events.once,
            off: events.off,

            emit(type, detail = null) {
                return events.emit(
                    type,
                    detail,
                    {
                        source: definition.id
                    }
                );
            }
        });

        return Object.freeze({
            module: Object.freeze({
                id: definition.id,
                name: definition.name,
                version: definition.version
            }),

            storage: moduleStorage,
            settings: moduleSettings,
            services: serviceAccess,
            events: eventAccess
        });
    }

    async function initializeRecord(record) {
        if (!record.enabled) {
            record.status = "disabled";
            return false;
        }

        if (record.status === "ready") {
            return true;
        }

        for (
            const dependencyId
            of record.definition.dependencies
        ) {
            const dependency =
                records.get(dependencyId);

            if (
                !dependency ||
                dependency.status !== "ready"
            ) {
                record.status = "error";

                record.error =
                    `Dependency "${dependencyId}" is not ready.`;

                publish(
                    "core:module:error",
                    {
                        id: record.definition.id,
                        message: record.error
                    }
                );

                return false;
            }
        }

        record.status = "initializing";
        record.error = null;

        publish(
            "core:module:initializing",
            {
                id: record.definition.id,
                version:
                    record.definition.version
            }
        );

        try {
            if (!record.context) {
                record.context =
                    createModuleContext(record);
            }

            await record.definition.initialize(
                record.context
            );

            record.status = "ready";

            publish(
                "core:module:ready",
                {
                    id: record.definition.id,
                    version:
                        record.definition.version
                }
            );

            return true;
        } catch (error) {
            record.status = "error";

            record.error =
                error instanceof Error
                    ? error.message
                    : String(error);

            publish(
                "core:module:error",
                {
                    id: record.definition.id,
                    message: record.error
                }
            );

            console.error(
                `Module "${record.definition.id}" failed to initialize.`,
                error
            );

            return false;
        }
    }

    function register(definition) {
        const normalized =
            normalizeDefinition(definition);

        if (records.has(normalized.id)) {
            throw new Error(
                `Module "${normalized.id}" is already registered.`
            );
        }

        let enabled =
            normalized.enabledByDefault;

        if (
            state.initialized &&
            Object.hasOwn(
                state.preferences,
                normalized.id
            )
        ) {
            enabled =
                state.preferences[normalized.id];
        }

        const record = {
            definition: normalized,
            enabled,

            status:
                state.initialized && !enabled
                    ? "disabled"
                    : "registered",

            error: null,
            context: null
        };

        records.set(
            normalized.id,
            record
        );

        if (state.initialized) {
            persistPreferences();
        }

        publish(
            "core:module:registered",
            {
                id: normalized.id,
                name: normalized.name,
                version: normalized.version
            }
        );

        return getPublicModule(record);
    }

    async function enable(id) {
        if (!state.initialized) {
            throw new Error(
                "Module registry is not initialized."
            );
        }

        const record = requireRecord(id);

        for (
            const dependencyId
            of record.definition.dependencies
        ) {
            const dependency =
                requireRecord(dependencyId);

            if (!dependency.enabled) {
                throw new Error(
                    `Module "${id}" requires enabled module "${dependencyId}".`
                );
            }

            if (dependency.status !== "ready") {
                const ready =
                    await initializeRecord(
                        dependency
                    );

                if (!ready) {
                    throw new Error(
                        `Module "${id}" cannot start because dependency "${dependencyId}" is unavailable.`
                    );
                }
            }
        }

        const stateChanged =
            !record.enabled;

        record.enabled = true;

        if (stateChanged) {
            persistPreferences();

            publish(
                "core:module:enabled",
                { id }
            );
        }

        return initializeRecord(record);
    }

    async function disable(id) {
        if (!state.initialized) {
            throw new Error(
                "Module registry is not initialized."
            );
        }

        const record = requireRecord(id);

        if (!record.enabled) {
            return false;
        }

        const dependents = [];

        for (const candidate of records.values()) {
            if (
                candidate.enabled &&
                candidate.definition.dependencies.includes(
                    id
                )
            ) {
                dependents.push(
                    candidate.definition.id
                );
            }
        }

        if (dependents.length > 0) {
            throw new Error(
                `Module "${id}" is required by: ${dependents.join(", ")}.`
            );
        }

        if (
            record.status === "ready" &&
            record.definition.dispose
        ) {
            await record.definition.dispose(
                record.context
            );
        }

        record.enabled = false;
        record.status = "disabled";
        record.error = null;

        persistPreferences();

        publish(
            "core:module:disabled",
            { id }
        );

        return true;
    }

    function has(id) {
        validateModuleId(id);

        return records.has(id);
    }

    function get(id) {
        return getPublicModule(
            requireRecord(id)
        );
    }

    function list() {
        return [...records.values()]
            .map(getPublicModule)
            .sort(
                (first, second) =>
                    first.name.localeCompare(
                        second.name
                    )
            );
    }

    function getViews() {
        const views = [];

        for (const record of records.values()) {
            if (
                !record.enabled ||
                record.status !== "ready"
            ) {
                continue;
            }

            for (
                const view
                of record.definition.views
            ) {
                views.push(
                    Object.freeze({
                        id:
                            `${record.definition.id}/${view.id}`,

                        moduleId:
                            record.definition.id,

                        label:
                            view.label,

                        order:
                            view.order,

                        render() {
                            return view.render(
                                record.context
                            );
                        }
                    })
                );
            }
        }

        return views.sort(
            (first, second) =>
                first.order - second.order ||
                first.label.localeCompare(
                    second.label
                )
        );
    }

    function getMetadata() {
        const modules =
            [...records.values()];

        return Object.freeze({
            initialized:
                state.initialized,

            registered:
                modules.length,

            enabled:
                modules.filter(
                    module => module.enabled
                ).length,

            ready:
                modules.filter(
                    module =>
                        module.status === "ready"
                ).length,

            disabled:
                modules.filter(
                    module =>
                        module.status === "disabled"
                ).length,

            errors:
                modules.filter(
                    module =>
                        module.status === "error"
                ).length
        });
    }

    async function initialize() {
        if (
            state.initialized ||
            state.initializing
        ) {
            return;
        }

        state.initializing = true;

        try {
            applyPreferences();

            const ordered =
                resolveInitializationOrder();

            for (const record of ordered) {
                await initializeRecord(record);
            }

            state.initialized = true;

            publish(
                "core:modules:ready",
                getMetadata()
            );
        } finally {
            state.initializing = false;
        }
    }

    const modules = Object.freeze({
        register,
        enable,
        disable,
        has,
        get,
        list,
        getViews,
        getMetadata
    });

    MCore.services.register(
        "modules",
        modules
    );

    MCore.registerInitializer({
        name: "modules",
        priority: 80,
        initialize
    });
})();