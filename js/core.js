"use strict";

(() => {
    const config = Object.freeze({
        name: "MSystem-M-Core",
        version: "0.7.0",

        requiredServices: Object.freeze([
            "events",
            "storage",
            "settings",
            "modules",
            "shell"
        ]),

        requiredInitializers: Object.freeze([
            "storage",
            "settings",
            "modules",
            "shell"
        ]),
    });

    const runtime = {
        status: "idle",
        startedAt: null,
        readyAt: null,
        error: null
    };

    const services = new Map();
    const initializers = new Map();

    let startPromise = null;

    function registerService(name, service) {
        if (typeof name !== "string" || !name) {
            throw new TypeError(
                "Service registration requires a valid name."
            );
        }

        if (!service) {
            throw new TypeError(
                `Service "${name}" requires an implementation.`
            );
        }

        if (services.has(name)) {
            throw new Error(
                `Service "${name}" is already registered.`
            );
        }

        services.set(name, service);

        return service;
    }

    function getService(name) {
        return services.get(name) ?? null;
    }

    function registerInitializer({
        name,
        priority = 100,
        initialize
    }) {
        if (runtime.status !== "idle") {
            throw new Error(
                "Initializers cannot be registered after startup begins."
            );
        }

        if (typeof name !== "string" || !name) {
            throw new TypeError(
                "Initializer registration requires a valid name."
            );
        }

        if (!Number.isInteger(priority)) {
            throw new TypeError(
                `Initializer "${name}" requires an integer priority.`
            );
        }

        if (typeof initialize !== "function") {
            throw new TypeError(
                `Initializer "${name}" requires an initialize function.`
            );
        }

        if (initializers.has(name)) {
            throw new Error(
                `Initializer "${name}" is already registered.`
            );
        }

        initializers.set(name, {
            name,
            priority,
            initialize
        });
    }

    function getOrderedInitializers() {
        return [...initializers.values()].sort(
            (first, second) =>
                first.priority - second.priority ||
                first.name.localeCompare(second.name)
        );
    }

    function validateStartup() {
        for (const name of config.requiredServices) {
            if (!services.has(name)) {
                throw new Error(
                    `Required service "${name}" is not registered.`
                );
            }
        }

        for (const name of config.requiredInitializers) {
            if (!initializers.has(name)) {
                throw new Error(
                    `Required initializer "${name}" is not registered.`
                );
            }
        }
    }

    function publish(type, detail = null) {
        const events = getService("events");

        if (!events) {
            return 0;
        }

        try {
            return events.emit(
                type,
                detail,
                { source: "core" }
            );
        } catch (error) {
            console.error(
                `M-Core failed to publish "${type}".`,
                error
            );

            return 0;
        }
    }

    function syncShellRuntime() {
        getService("shell")?.syncRuntime?.();
    }

    async function boot() {
        runtime.status = "starting";
        runtime.startedAt = new Date();
        runtime.readyAt = null;
        runtime.error = null;

        let activeInitializer = null;

        try {
            validateStartup();

            publish(
                "core:runtime:starting",
                { version: config.version }
            );

            for (const initializer of getOrderedInitializers()) {
                activeInitializer = initializer.name;

                publish(
                    "core:initializer:starting",
                    {
                        name: initializer.name,
                        priority: initializer.priority
                    }
                );

                await initializer.initialize();

                publish(
                    "core:initializer:ready",
                    {
                        name: initializer.name,
                        priority: initializer.priority
                    }
                );
            }

            runtime.status = "ready";
            runtime.readyAt = new Date();

            syncShellRuntime();

            publish(
                "core:runtime:ready",
                {
                    version: config.version,
                    startedAt: runtime.startedAt.toISOString(),
                    readyAt: runtime.readyAt.toISOString()
                }
            );

            console.info(
                `${config.name} ${config.version} initialized.`
            );

            return true;
        } catch (error) {
            runtime.status = "error";

            runtime.error = {
                initializer: activeInitializer,
                message:
                    error instanceof Error
                        ? error.message
                        : String(error)
            };

            syncShellRuntime();

            publish(
                "core:runtime:error",
                {
                    initializer: runtime.error.initializer,
                    message: runtime.error.message
                }
            );

            console.error(
                `${config.name} failed to initialize.`,
                error
            );

            return false;
        }
    }

    function start() {
        if (!startPromise) {
            startPromise = boot();
        }

        return startPromise;
    }

    function getRuntime() {
        return Object.freeze({
            status: runtime.status,

            startedAt: runtime.startedAt
                ? new Date(runtime.startedAt)
                : null,

            readyAt: runtime.readyAt
                ? new Date(runtime.readyAt)
                : null,

            error: runtime.error
                ? Object.freeze({ ...runtime.error })
                : null
        });
    }

    const MCore = {
        config,

        get name() {
            return config.name;
        },

        get version() {
            return config.version;
        },

        start,
        getRuntime,
        registerInitializer,

        services: Object.freeze({
            register: registerService,
            get: getService,

            has(name) {
                return services.has(name);
            },

            list() {
                return [...services.keys()];
            }
        })
    };

    window.MCore = MCore;

    document.addEventListener(
        "DOMContentLoaded",
        () => {
            void MCore.start();
        },
        { once: true }
    );
})();