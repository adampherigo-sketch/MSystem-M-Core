"use strict";

(() => {
    const MCore = window.MCore;

    if (!MCore) {
        throw new Error("M-Core runtime is unavailable.");
    }

    const VIEW_ROUTE_PATTERN =
        /^[a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)?$/;

    const views = new Map();

    const elements = {
        view: null,
        desktopNavigation: null,
        mobileNavigation: null,
        version: null,
        status: null
    };

    let activeViewId = null;
    let initialized = false;

    function validateView({
        id,
        label,
        order,
        render
    }) {
        if (
            typeof id !== "string" ||
            !VIEW_ROUTE_PATTERN.test(id)
        ) {
            throw new TypeError(
                `Invalid view id: "${id}".`
            );
        }

        if (
            typeof label !== "string" ||
            !label.trim()
        ) {
            throw new TypeError(
                `View "${id}" requires a label.`
            );
        }

        if (!Number.isInteger(order)) {
            throw new TypeError(
                `View "${id}" requires an integer order.`
            );
        }

        if (typeof render !== "function") {
            throw new TypeError(
                `View "${id}" requires a render function.`
            );
        }
    }

    function addView({
        id,
        label,
        order = 0,
        render,
        source = "core",
        moduleId = null
    }) {
        validateView({
            id,
            label,
            order,
            render
        });

        if (views.has(id)) {
            throw new Error(
                `View "${id}" is already registered.`
            );
        }

        views.set(
            id,
            Object.freeze({
                id,
                label: label.trim(),
                order,
                render,
                source,
                moduleId
            })
        );
    }

    function registerView(definition) {
        addView({
            ...definition,
            source: "core"
        });

        if (initialized) {
            renderNavigation();
            resolveRoute();
        }
    }

    function getOrderedViews() {
        return [...views.values()].sort(
            (first, second) =>
                first.order - second.order ||
                first.label.localeCompare(
                    second.label
                )
        );
    }

    function createNavigation() {
        const list =
            document.createElement("ul");

        list.className = "nav-list";

        for (const view of getOrderedViews()) {
            const item =
                document.createElement("li");

            const link =
                document.createElement("a");

            link.className = "nav-link";
            link.href = `#${view.id}`;
            link.dataset.viewId = view.id;
            link.textContent = view.label;

            item.append(link);
            list.append(item);
        }

        return list;
    }

    function renderNavigation() {
        elements.desktopNavigation.replaceChildren(
            createNavigation()
        );

        elements.mobileNavigation.replaceChildren(
            createNavigation()
        );

        updateNavigation(activeViewId);
    }

    function updateNavigation(viewId) {
        const links =
            document.querySelectorAll(
                "[data-view-id]"
            );

        for (const link of links) {
            if (
                viewId &&
                link.dataset.viewId === viewId
            ) {
                link.setAttribute(
                    "aria-current",
                    "page"
                );
            } else {
                link.removeAttribute(
                    "aria-current"
                );
            }
        }
    }

    function syncModuleViews() {
        for (
            const [id, view]
            of [...views.entries()]
        ) {
            if (view.source === "module") {
                views.delete(id);
            }
        }

        const modules =
            MCore.services.get("modules");

        if (!modules) {
            return;
        }

        for (const view of modules.getViews()) {
            addView({
                id: view.id,
                label: view.label,
                order: view.order,
                render: view.render,
                source: "module",
                moduleId: view.moduleId
            });
        }
    }

    function handleModuleChange() {
        const previousView =
            activeViewId;

        syncModuleViews();
        renderNavigation();

        if (
            previousView &&
            !views.has(previousView)
        ) {
            const defaultView =
                getDefaultView();

            if (defaultView) {
                window.location.hash =
                    defaultView;
            }

            return;
        }

        resolveRoute();
    }

    function bindModuleEvents() {
        const events =
            MCore.services.get("events");

        if (!events) {
            return;
        }

        events.on(
            "core:module:ready",
            handleModuleChange
        );

        events.on(
            "core:module:disabled",
            handleModuleChange
        );

        events.on(
            "core:module:error",
            handleModuleChange
        );
    }

    function getRequestedView() {
        return window.location.hash
            .slice(1)
            .trim();
    }

    function getDefaultView() {
        return getOrderedViews()[0]?.id ?? null;
    }

    function renderView(viewId) {
        const view = views.get(viewId);

        if (!view) {
            return false;
        }

        const content = view.render();

        if (!(content instanceof Node)) {
            throw new TypeError(
                `View "${view.id}" did not return a DOM node.`
            );
        }

        elements.view.replaceChildren(
            content
        );

        activeViewId = view.id;

        updateNavigation(view.id);

        document.title =
            `${view.label} | ${MCore.name}`;

        elements.view.focus();

        return true;
    }

    function resolveRoute() {
        const requestedView =
            getRequestedView();

        if (
            requestedView &&
            renderView(requestedView)
        ) {
            return;
        }

        const defaultView =
            getDefaultView();

        if (!defaultView) {
            throw new Error(
                "No application views are registered."
            );
        }

        if (
            window.location.hash !==
            `#${defaultView}`
        ) {
            window.location.hash =
                defaultView;

            return;
        }

        renderView(defaultView);
    }

    function createPageHeader(
        eyebrow,
        title,
        description
    ) {
        const header =
            document.createElement("header");

        const eyebrowElement =
            document.createElement("p");

        const titleElement =
            document.createElement("h2");

        const descriptionElement =
            document.createElement("p");

        header.className = "page-header";

        eyebrowElement.className =
            "page-header__eyebrow";

        eyebrowElement.textContent =
            eyebrow;

        titleElement.textContent =
            title;

        descriptionElement.className =
            "page-header__description";

        descriptionElement.textContent =
            description;

        header.append(
            eyebrowElement,
            titleElement,
            descriptionElement
        );

        return header;
    }

    function createOverviewView() {
        const page =
            document.createElement("section");

        const panel =
            document.createElement("div");

        const body =
            document.createElement("div");

        const title =
            document.createElement("h3");

        const description =
            document.createElement("p");

        page.className = "page";

        page.append(
            createPageHeader(
                "M-Core",
                "Overview",
                "Shared application infrastructure for the MSystem platform."
            )
        );

        panel.className = "panel";
        body.className = "panel__body";

        title.className =
            "panel__title";

        title.textContent =
            "Application shell online";

        description.className =
            "panel__description";

        description.textContent =
            "The core header, navigation, view system, content container and responsive layout are active.";

        body.append(
            title,
            description
        );

        panel.append(body);
        page.append(panel);

        return page;
    }

    function createSystemView() {
        const page =
            document.createElement("section");

        const panel =
            document.createElement("div");

        const body =
            document.createElement("div");

        const list =
            document.createElement("dl");

        const runtime =
            MCore.getRuntime();

        page.className = "page";

        page.append(
            createPageHeader(
                "M-Core",
                "System",
                "Current runtime information for the core application."
            )
        );

        panel.className = "panel";
        body.className = "panel__body";
        list.className = "system-list";

        const startedAt =
            runtime.startedAt
                ? runtime.startedAt.toLocaleString()
                : "Unavailable";

        const readyAt =
            runtime.readyAt
                ? runtime.readyAt.toLocaleString()
                : "Unavailable";

        const details = [
            ["Application", MCore.name],
            ["Version", MCore.version],
            ["Status", runtime.status],
            ["Started", startedAt],
            ["Ready", readyAt]
        ];

        for (
            const [label, value]
            of details
        ) {
            const row =
                document.createElement("div");

            const term =
                document.createElement("dt");

            const definition =
                document.createElement("dd");

            row.className =
                "system-list__row";

            term.textContent = label;
            definition.textContent = value;

            row.append(
                term,
                definition
            );

            list.append(row);
        }

        body.append(list);
        panel.append(body);
        page.append(panel);

        return page;
    }

    function registerCoreViews() {
        registerView({
            id: "overview",
            label: "Overview",
            order: 10,
            render: createOverviewView
        });

        registerView({
            id: "system",
            label: "System",
            order: 20,
            render: createSystemView
        });
    }

    function cacheElements() {
        elements.view =
            document.querySelector(
                "#mcore-view"
            );

        elements.desktopNavigation =
            document.querySelector(
                "#mcore-navigation"
            );

        elements.mobileNavigation =
            document.querySelector(
                "#mcore-bottom-navigation"
            );

        elements.version =
            document.querySelector(
                "#mcore-version"
            );

        elements.status =
            document.querySelector(
                "#mcore-runtime-status"
            );

        const missingElement =
            Object.entries(elements).find(
                ([, element]) => !element
            );

        if (missingElement) {
            throw new Error(
                `Required shell element "${missingElement[0]}" was not found.`
            );
        }
    }

    function syncRuntime() {
        if (
            !elements.version ||
            !elements.status
        ) {
            return;
        }

        const runtime =
            MCore.getRuntime();

        elements.version.textContent =
            `v${MCore.version}`;

        elements.status.textContent =
            runtime.status
                .charAt(0)
                .toUpperCase() +
            runtime.status.slice(1);

        elements.status.dataset.status =
            runtime.status;
    }

    function initialize() {
        cacheElements();
        registerCoreViews();
        syncModuleViews();
        renderNavigation();
        syncRuntime();
        bindModuleEvents();

        initialized = true;

        resolveRoute();

        window.addEventListener(
            "hashchange",
            resolveRoute
        );
    }

    function navigate(viewId) {
        if (!views.has(viewId)) {
            return false;
        }

        window.location.hash = viewId;

        return true;
    }

    const shell = Object.freeze({
        initialize,
        registerView,
        syncRuntime,
        navigate,

        getActiveView() {
            return activeViewId;
        }
    });

    MCore.services.register(
        "shell",
        shell
    );

    MCore.registerInitializer({
        name: "shell",
        priority: 100,
        initialize
    });
})();