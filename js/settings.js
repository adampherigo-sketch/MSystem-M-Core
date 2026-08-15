"use strict";

(() => {
    const MCore = window.MCore;

    if (!MCore) {
        throw new Error("M-Core runtime is unavailable.");
    }

    const NAMESPACE_PATTERN = /^[a-z][a-z0-9-]*$/;

    const KEY_PATTERN =
        /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/;

    const PROFILE_ID_PATTERN =
        /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

    const storageScopeName = "core.settings";
    const stateKey = "state";
    const stateVersion = 1;

    const definitions = new Map();
    const featureDefinitions = new Map();

    const state = {
        initialized: false,
        document: null
    };

    function createState() {
        return {
            version: stateVersion,
            values: {},
            profiles: {},
            features: {},
            profileFeatures: {}
        };
    }

    function isPlainObject(value) {
        if (
            value === null ||
            typeof value !== "object"
        ) {
            return false;
        }

        const prototype =
            Object.getPrototypeOf(value);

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

        for (
            const [key, entry]
            of Object.entries(value)
        ) {
            assertSerializable(
                entry,
                `${path}.${key}`,
                seen
            );
        }

        seen.delete(value);
    }

    function copy(value) {
        return JSON.parse(
            JSON.stringify(value)
        );
    }

    function getStorage() {
        const storage =
            MCore.services.get("storage");

        if (!storage) {
            throw new Error(
                "Settings service requires storage."
            );
        }

        return storage.scope(
            storageScopeName
        );
    }

    function getEvents() {
        const events =
            MCore.services.get("events");

        if (!events) {
            throw new Error(
                "Settings service requires the event service."
            );
        }

        return events;
    }

    function publish(type, detail = null) {
        return getEvents().emit(
            type,
            detail,
            {
                source: "core.settings"
            }
        );
    }

    function validateNamespace(namespace) {
        if (
            typeof namespace !== "string" ||
            !NAMESPACE_PATTERN.test(namespace)
        ) {
            throw new TypeError(
                `Invalid settings namespace: "${namespace}".`
            );
        }
    }

    function validateKey(key) {
        if (
            typeof key !== "string" ||
            !KEY_PATTERN.test(key)
        ) {
            throw new TypeError(
                `Invalid setting key: "${key}".`
            );
        }
    }

    function validateProfileId(profileId) {
        if (
            typeof profileId !== "string" ||
            !PROFILE_ID_PATTERN.test(profileId)
        ) {
            throw new TypeError(
                `Invalid profile id: "${profileId}".`
            );
        }
    }

    function createId(namespace, key) {
        validateNamespace(namespace);
        validateKey(key);

        return `${namespace}.${key}`;
    }

    function getProfileId(options = {}) {
        if (
            !isPlainObject(options)
        ) {
            throw new TypeError(
                "Settings options must be an object."
            );
        }

        const profileId =
            options.profileId ?? null;

        if (profileId !== null) {
            validateProfileId(profileId);
        }

        return profileId;
    }

    function normalizeProfiles(value) {
        if (!isPlainObject(value)) {
            return {};
        }

        const profiles = {};

        for (
            const [profileId, entries]
            of Object.entries(value)
        ) {
            if (
                !PROFILE_ID_PATTERN.test(profileId) ||
                !isPlainObject(entries)
            ) {
                continue;
            }

            profiles[profileId] =
                copy(entries);
        }

        return profiles;
    }

    function normalizeState(value) {
        if (
            !isPlainObject(value) ||
            value.version !== stateVersion
        ) {
            return createState();
        }

        return {
            version: stateVersion,

            values:
                isPlainObject(value.values)
                    ? copy(value.values)
                    : {},

            profiles:
                normalizeProfiles(
                    value.profiles
                ),

            features:
                isPlainObject(value.features)
                    ? copy(value.features)
                    : {},

            profileFeatures:
                normalizeProfiles(
                    value.profileFeatures
                )
        };
    }

    function ensureInitialized() {
        if (!state.initialized) {
            throw new Error(
                "Settings service is not initialized."
            );
        }
    }

    function persist() {
        ensureInitialized();

        getStorage().set(
            stateKey,
            state.document
        );
    }

    function validateValue(
        definition,
        value
    ) {
        assertSerializable(value);

        let valid;

        try {
            valid =
                definition.validate(value);
        } catch (error) {
            throw new TypeError(
                `Validation failed for setting "${definition.id}".`,
                {
                    cause: error
                }
            );
        }

        if (valid !== true) {
            throw new TypeError(
                `Invalid value for setting "${definition.id}".`
            );
        }
    }

    function getDefinition(id) {
        const definition =
            definitions.get(id);

        if (!definition) {
            throw new Error(
                `Setting "${id}" is not defined.`
            );
        }

        return definition;
    }

    function getFeatureDefinition(id) {
        const definition =
            featureDefinitions.get(id);

        if (!definition) {
            throw new Error(
                `Feature "${id}" is not defined.`
            );
        }

        return definition;
    }

    function removeProfileIfEmpty(
        collection,
        profileId
    ) {
        const profile =
            collection[profileId];

        if (
            profile &&
            Object.keys(profile).length === 0
        ) {
            delete collection[profileId];
        }
    }

    function scrubSettingOverrides(
        definition
    ) {
        if (!state.initialized) {
            return false;
        }

        let changed = false;
        const id = definition.id;

        if (
            Object.hasOwn(
                state.document.values,
                id
            )
        ) {
            try {
                validateValue(
                    definition,
                    state.document.values[id]
                );
            } catch {
                delete state.document.values[id];
                changed = true;
            }
        }

        for (
            const [profileId, profile]
            of Object.entries(
                state.document.profiles
            )
        ) {
            if (
                !Object.hasOwn(
                    profile,
                    id
                )
            ) {
                continue;
            }

            try {
                validateValue(
                    definition,
                    profile[id]
                );
            } catch {
                delete profile[id];

                removeProfileIfEmpty(
                    state.document.profiles,
                    profileId
                );

                changed = true;
            }
        }

        return changed;
    }

    function scrubFeatureOverrides(
        definition
    ) {
        if (!state.initialized) {
            return false;
        }

        let changed = false;
        const id = definition.id;

        if (
            Object.hasOwn(
                state.document.features,
                id
            ) &&
            typeof state.document.features[id] !==
                "boolean"
        ) {
            delete state.document.features[id];
            changed = true;
        }

        for (
            const [profileId, profile]
            of Object.entries(
                state.document.profileFeatures
            )
        ) {
            if (
                !Object.hasOwn(profile, id)
            ) {
                continue;
            }

            if (
                typeof profile[id] !==
                "boolean"
            ) {
                delete profile[id];

                removeProfileIfEmpty(
                    state.document.profileFeatures,
                    profileId
                );

                changed = true;
            }
        }

        return changed;
    }

    function defineSetting({
        namespace,
        key,
        defaultValue,
        label = "",
        description = "",
        validate = () => true
    }) {
        const id =
            createId(namespace, key);

        if (definitions.has(id)) {
            throw new Error(
                `Setting "${id}" is already defined.`
            );
        }

        if (typeof validate !== "function") {
            throw new TypeError(
                `Setting "${id}" requires a validation function.`
            );
        }

        if (typeof label !== "string") {
            throw new TypeError(
                `Setting "${id}" has an invalid label.`
            );
        }

        if (typeof description !== "string") {
            throw new TypeError(
                `Setting "${id}" has an invalid description.`
            );
        }

        assertSerializable(defaultValue);

        const definition =
            Object.freeze({
                id,
                namespace,
                key,
                label:
                    label.trim() || key,

                description:
                    description.trim(),

                defaultValue:
                    copy(defaultValue),

                validate
            });

        validateValue(
            definition,
            definition.defaultValue
        );

        definitions.set(
            id,
            definition
        );

        if (
            scrubSettingOverrides(
                definition
            )
        ) {
            persist();
        }

        return Object.freeze({
            id,
            namespace,
            key,
            label: definition.label,
            description:
                definition.description,

            defaultValue:
                copy(
                    definition.defaultValue
                )
        });
    }

    function defineFeature({
        namespace,
        key,
        defaultEnabled = false,
        label = "",
        description = ""
    }) {
        const id =
            createId(namespace, key);

        if (
            featureDefinitions.has(id)
        ) {
            throw new Error(
                `Feature "${id}" is already defined.`
            );
        }

        if (
            typeof defaultEnabled !==
            "boolean"
        ) {
            throw new TypeError(
                `Feature "${id}" requires a boolean default state.`
            );
        }

        if (typeof label !== "string") {
            throw new TypeError(
                `Feature "${id}" has an invalid label.`
            );
        }

        if (
            typeof description !==
            "string"
        ) {
            throw new TypeError(
                `Feature "${id}" has an invalid description.`
            );
        }

        const definition =
            Object.freeze({
                id,
                namespace,
                key,

                label:
                    label.trim() || key,

                description:
                    description.trim(),

                defaultEnabled
            });

        featureDefinitions.set(
            id,
            definition
        );

        if (
            scrubFeatureOverrides(
                definition
            )
        ) {
            persist();
        }

        return Object.freeze({
            ...definition
        });
    }

    function getSetting(
        id,
        options = {}
    ) {
        ensureInitialized();

        const definition =
            getDefinition(id);

        const profileId =
            getProfileId(options);

        if (profileId) {
            const profile =
                state.document.profiles[
                    profileId
                ];

            if (
                profile &&
                Object.hasOwn(profile, id)
            ) {
                return copy(profile[id]);
            }
        }

        if (
            Object.hasOwn(
                state.document.values,
                id
            )
        ) {
            return copy(
                state.document.values[id]
            );
        }

        return copy(
            definition.defaultValue
        );
    }

    function setSetting(
        id,
        value,
        options = {}
    ) {
        ensureInitialized();

        const definition =
            getDefinition(id);

        const profileId =
            getProfileId(options);

        validateValue(
            definition,
            value
        );

        if (profileId) {
            if (
                !state.document.profiles[
                    profileId
                ]
            ) {
                state.document.profiles[
                    profileId
                ] = {};
            }

            state.document.profiles[
                profileId
            ][id] = copy(value);
        } else {
            state.document.values[id] =
                copy(value);
        }

        persist();

        publish(
            "core:setting:changed",
            {
                id,
                profileId,
                value: copy(value)
            }
        );

        return copy(value);
    }

    function resetSetting(
        id,
        options = {}
    ) {
        ensureInitialized();

        getDefinition(id);

        const profileId =
            getProfileId(options);

        let removed = false;

        if (profileId) {
            const profile =
                state.document.profiles[
                    profileId
                ];

            if (
                profile &&
                Object.hasOwn(profile, id)
            ) {
                delete profile[id];

                removeProfileIfEmpty(
                    state.document.profiles,
                    profileId
                );

                removed = true;
            }
        } else if (
            Object.hasOwn(
                state.document.values,
                id
            )
        ) {
            delete state.document.values[id];
            removed = true;
        }

        if (!removed) {
            return false;
        }

        persist();

        publish(
            "core:setting:reset",
            {
                id,
                profileId,
                value:
                    getSetting(
                        id,
                        options
                    )
            }
        );

        return true;
    }

    function hasSettingOverride(
        id,
        options = {}
    ) {
        ensureInitialized();

        getDefinition(id);

        const profileId =
            getProfileId(options);

        if (profileId) {
            return Boolean(
                state.document.profiles[
                    profileId
                ] &&
                Object.hasOwn(
                    state.document.profiles[
                        profileId
                    ],
                    id
                )
            );
        }

        return Object.hasOwn(
            state.document.values,
            id
        );
    }

    function isFeatureEnabled(
        id,
        options = {}
    ) {
        ensureInitialized();

        const definition =
            getFeatureDefinition(id);

        const profileId =
            getProfileId(options);

        if (profileId) {
            const profile =
                state.document
                    .profileFeatures[
                        profileId
                    ];

            if (
                profile &&
                Object.hasOwn(
                    profile,
                    id
                )
            ) {
                return profile[id];
            }
        }

        if (
            Object.hasOwn(
                state.document.features,
                id
            )
        ) {
            return state.document
                .features[id];
        }

        return definition.defaultEnabled;
    }

    function setFeature(
        id,
        enabled,
        options = {}
    ) {
        ensureInitialized();

        getFeatureDefinition(id);

        if (typeof enabled !== "boolean") {
            throw new TypeError(
                `Feature "${id}" requires a boolean state.`
            );
        }

        const profileId =
            getProfileId(options);

        if (profileId) {
            if (
                !state.document
                    .profileFeatures[
                        profileId
                    ]
            ) {
                state.document
                    .profileFeatures[
                        profileId
                    ] = {};
            }

            state.document
                .profileFeatures[
                    profileId
                ][id] = enabled;
        } else {
            state.document.features[id] =
                enabled;
        }

        persist();

        publish(
            "core:feature:changed",
            {
                id,
                profileId,
                enabled
            }
        );

        return enabled;
    }

    function resetFeature(
        id,
        options = {}
    ) {
        ensureInitialized();

        getFeatureDefinition(id);

        const profileId =
            getProfileId(options);

        let removed = false;

        if (profileId) {
            const profile =
                state.document
                    .profileFeatures[
                        profileId
                    ];

            if (
                profile &&
                Object.hasOwn(
                    profile,
                    id
                )
            ) {
                delete profile[id];

                removeProfileIfEmpty(
                    state.document
                        .profileFeatures,
                    profileId
                );

                removed = true;
            }
        } else if (
            Object.hasOwn(
                state.document.features,
                id
            )
        ) {
            delete state.document
                .features[id];

            removed = true;
        }

        if (!removed) {
            return false;
        }

        persist();

        publish(
            "core:feature:reset",
            {
                id,
                profileId,

                enabled:
                    isFeatureEnabled(
                        id,
                        options
                    )
            }
        );

        return true;
    }

    function hasFeatureOverride(
        id,
        options = {}
    ) {
        ensureInitialized();

        getFeatureDefinition(id);

        const profileId =
            getProfileId(options);

        if (profileId) {
            return Boolean(
                state.document
                    .profileFeatures[
                        profileId
                    ] &&
                Object.hasOwn(
                    state.document
                        .profileFeatures[
                            profileId
                        ],
                    id
                )
            );
        }

        return Object.hasOwn(
            state.document.features,
            id
        );
    }

    function listDefinitions(
        namespace = null
    ) {
        if (namespace !== null) {
            validateNamespace(namespace);
        }

        return [...definitions.values()]
            .filter(
                definition =>
                    namespace === null ||
                    definition.namespace ===
                        namespace
            )
            .map(
                definition =>
                    Object.freeze({
                        id: definition.id,
                        namespace:
                            definition.namespace,
                        key: definition.key,
                        label: definition.label,

                        description:
                            definition.description,

                        defaultValue:
                            copy(
                                definition.defaultValue
                            )
                    })
            );
    }

    function listFeatureDefinitions(
        namespace = null
    ) {
        if (namespace !== null) {
            validateNamespace(namespace);
        }

        return [...featureDefinitions.values()]
            .filter(
                definition =>
                    namespace === null ||
                    definition.namespace ===
                        namespace
            )
            .map(
                definition =>
                    Object.freeze({
                        ...definition
                    })
            );
    }

    function getNamespaceValues(
        namespace,
        options = {}
    ) {
        const result = {};

        for (
            const definition
            of definitions.values()
        ) {
            if (
                definition.namespace !==
                namespace
            ) {
                continue;
            }

            result[definition.key] =
                getSetting(
                    definition.id,
                    options
                );
        }

        return result;
    }

    function resetProfile(profileId) {
        ensureInitialized();
        validateProfileId(profileId);

        let changed = false;

        if (
            state.document.profiles[
                profileId
            ]
        ) {
            delete state.document.profiles[
                profileId
            ];

            changed = true;
        }

        if (
            state.document.profileFeatures[
                profileId
            ]
        ) {
            delete state.document
                .profileFeatures[
                    profileId
                ];

            changed = true;
        }

        if (!changed) {
            return false;
        }

        persist();

        publish(
            "core:profile-settings:reset",
            {
                profileId
            }
        );

        return true;
    }

    function createNamespace(namespace) {
        validateNamespace(namespace);

        function fullId(key) {
            return createId(
                namespace,
                key
            );
        }

        const features =
            Object.freeze({
                define(definition) {
                    return defineFeature({
                        ...definition,
                        namespace
                    });
                },

                isEnabled(
                    key,
                    options = {}
                ) {
                    return isFeatureEnabled(
                        fullId(key),
                        options
                    );
                },

                enable(
                    key,
                    options = {}
                ) {
                    return setFeature(
                        fullId(key),
                        true,
                        options
                    );
                },

                disable(
                    key,
                    options = {}
                ) {
                    return setFeature(
                        fullId(key),
                        false,
                        options
                    );
                },

                reset(
                    key,
                    options = {}
                ) {
                    return resetFeature(
                        fullId(key),
                        options
                    );
                },

                hasOverride(
                    key,
                    options = {}
                ) {
                    return hasFeatureOverride(
                        fullId(key),
                        options
                    );
                },

                list() {
                    return listFeatureDefinitions(
                        namespace
                    );
                }
            });

        return Object.freeze({
            define(definition) {
                return defineSetting({
                    ...definition,
                    namespace
                });
            },

            get(
                key,
                options = {}
            ) {
                return getSetting(
                    fullId(key),
                    options
                );
            },

            set(
                key,
                value,
                options = {}
            ) {
                return setSetting(
                    fullId(key),
                    value,
                    options
                );
            },

            reset(
                key,
                options = {}
            ) {
                return resetSetting(
                    fullId(key),
                    options
                );
            },

            hasOverride(
                key,
                options = {}
            ) {
                return hasSettingOverride(
                    fullId(key),
                    options
                );
            },

            all(options = {}) {
                return getNamespaceValues(
                    namespace,
                    options
                );
            },

            list() {
                return listDefinitions(
                    namespace
                );
            },

            features
        });
    }

    function getMetadata() {
        ensureInitialized();

        return Object.freeze({
            initialized:
                state.initialized,

            definitions:
                definitions.size,

            features:
                featureDefinitions.size,

            applicationOverrides:
                Object.keys(
                    state.document.values
                ).length,

            featureOverrides:
                Object.keys(
                    state.document.features
                ).length,

            profiles:
                new Set([
                    ...Object.keys(
                        state.document.profiles
                    ),

                    ...Object.keys(
                        state.document
                            .profileFeatures
                    )
                ]).size
        });
    }

    function initialize() {
        const stored =
            getStorage().get(
                stateKey,
                null
            );

        const normalized =
            normalizeState(stored);

        state.document = normalized;
        state.initialized = true;

        let changed =
            stored === null ||
            JSON.stringify(stored) !==
                JSON.stringify(normalized);

        for (
            const definition
            of definitions.values()
        ) {
            changed =
                scrubSettingOverrides(
                    definition
                ) || changed;
        }

        for (
            const definition
            of featureDefinitions.values()
        ) {
            changed =
                scrubFeatureOverrides(
                    definition
                ) || changed;
        }

        if (changed) {
            persist();
        }

        publish(
            "core:settings:ready",
            getMetadata()
        );
    }

    const settings =
        Object.freeze({
            namespace:
                createNamespace,

            resetProfile,
            getMetadata,

            definitions:
                Object.freeze({
                    list:
                        listDefinitions
                }),

            features:
                Object.freeze({
                    list:
                        listFeatureDefinitions
                })
        });

    MCore.services.register(
        "settings",
        settings
    );

    MCore.registerInitializer({
        name: "settings",
        priority: 70,
        initialize
    });
})();