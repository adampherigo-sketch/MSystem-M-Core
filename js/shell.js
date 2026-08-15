"use strict";

(() => {
    const MCore = window.MCore;

    if (!MCore) {
        throw new Error("M-Core runtime is unavailable.");
    }

    const views = new Map();

    const elements = {
        view: null,
        desktopNavigation: null,
        mobileNavigation: null,
        version: null,
        status: null
    };

    function registerView({ id, label, order = 0, render }) {
        if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) {
            throw new TypeError(`Invalid view id: "${id}".`);
        }

        if (!label || typeof label !== "string") {
            throw new TypeError(`View "${id}" requires a label.`);
        }

        if (typeof render !== "function") {
            throw new TypeError(
                `View "${id}" requires a render function.`
            );
        }

        if (views.has(id)) {
            throw new Error(`View "${id}" is already registered.`);
        }

        views.set(id, {
            id,
            label,
            order,
            render
        });
    }

    function getOrderedViews() {
        return [...views.values()].sort(
            (first, second) => first.order - second.order
        );
    }

    function createNavigation() {
        const list = document.createElement("ul");
        list.className = "nav-list";

        for (const view of getOrderedViews()) {
            const item = document.createElement("li");
            const link = document.createElement("a");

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
    }

    function updateNavigation(activeViewId) {
        const links = document.querySelectorAll(
            "[data-view-id]"
        );

        for (const link of links) {
            if (link.dataset.viewId === activeViewId) {
                link.setAttribute("aria-current", "page");
            } else {
                link.removeAttribute("aria-current");
            }
        }
    }

    function getRequestedView() {
        return window.location.hash.slice(1).trim();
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

        elements.view.replaceChildren(content);

        MCore.state.activeView = view.id;

        updateNavigation(view.id);

        document.title = `${view.label} | ${MCore.name}`;

        elements.view.focus();

        return true;
    }

    function resolveRoute() {
        const requestedView = getRequestedView();

        if (requestedView && renderView(requestedView)) {
            return;
        }

        const defaultView = getDefaultView();

        if (!defaultView) {
            throw new Error("No application views are registered.");
        }

        if (window.location.hash !== `#${defaultView}`) {
            window.location.hash = defaultView;
            return;
        }

        renderView(defaultView);
    }

    function createPageHeader(eyebrow, title, description) {
        const header = document.createElement("header");
        const eyebrowElement = document.createElement("p");
        const titleElement = document.createElement("h2");
        const descriptionElement = document.createElement("p");

        header.className = "page-header";

        eyebrowElement.className = "page-header__eyebrow";
        eyebrowElement.textContent = eyebrow;

        titleElement.textContent = title;

        descriptionElement.className = "page-header__description";
        descriptionElement.textContent = description;

        header.append(
            eyebrowElement,
            titleElement,
            descriptionElement
        );

        return header;
    }

    function createOverviewView() {
        const page = document.createElement("section");
        const panel = document.createElement("div");
        const body = document.createElement("div");
        const title = document.createElement("h3");
        const description = document.createElement("p");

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

        title.className = "panel__title";
        title.textContent = "Application shell online";

        description.className = "panel__description";
        description.textContent =
            "The core header, navigation, view system, content container and responsive layout are active.";

        body.append(title, description);
        panel.append(body);
        page.append(panel);

        return page;
    }

    function createSystemView() {
        const page = document.createElement("section");
        const panel = document.createElement("div");
        const body = document.createElement("div");
        const list = document.createElement("dl");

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

        const startedAt = MCore.state.startedAt
            ? MCore.state.startedAt.toLocaleString()
            : "Unavailable";

        const details = [
            ["Application", MCore.name],
            ["Version", MCore.version],
            ["Status", MCore.state.status],
            ["Started", startedAt]
        ];

        for (const [label, value] of details) {
            const row = document.createElement("div");
            const term = document.createElement("dt");
            const definition = document.createElement("dd");

            row.className = "system-list__row";

            term.textContent = label;
            definition.textContent = value;

            row.append(term, definition);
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
        elements.view = document.querySelector("#mcore-view");
        elements.desktopNavigation =
            document.querySelector("#mcore-navigation");
        elements.mobileNavigation =
            document.querySelector("#mcore-bottom-navigation");
        elements.version =
            document.querySelector("#mcore-version");
        elements.status =
            document.querySelector("#mcore-runtime-status");

        const missingElement = Object.entries(elements).find(
            ([, element]) => !element
        );

        if (missingElement) {
            throw new Error(
                `Required shell element "${missingElement[0]}" was not found.`
            );
        }
    }

    function syncRuntime() {
        if (!elements.version || !elements.status) {
            return;
        }

        elements.version.textContent = `v${MCore.version}`;

        elements.status.textContent =
            MCore.state.status.charAt(0).toUpperCase() +
            MCore.state.status.slice(1);

        elements.status.dataset.status = MCore.state.status;
    }

    function initialize() {
        cacheElements();
        registerCoreViews();
        renderNavigation();
        syncRuntime();
        resolveRoute();

        window.addEventListener(
            "hashchange",
            resolveRoute
        );
    }

    MCore.shell = {
        initialize,
        registerView,
        syncRuntime,

        navigate(viewId) {
            if (!views.has(viewId)) {
                return false;
            }

            window.location.hash = viewId;
            return true;
        },

        getActiveView() {
            return MCore.state.activeView;
        }
    };
})();