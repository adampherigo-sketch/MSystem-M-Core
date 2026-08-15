"use strict";

(() => {
    const MCore = window.MCore;

    if (!MCore) {
        throw new Error("M-Core runtime is unavailable.");
    }

    const EVENT_PATTERN =
        /^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*){2,}$/;

    const SOURCE_PATTERN =
        /^[a-z][a-z0-9.-]*$/;

    const listeners = new Map();

    function validateEventType(type) {
        if (
            typeof type !== "string" ||
            !EVENT_PATTERN.test(type)
        ) {
            throw new TypeError(
                `Invalid event type: "${type}".`
            );
        }
    }

    function validateSource(source) {
        if (
            typeof source !== "string" ||
            !SOURCE_PATTERN.test(source)
        ) {
            throw new TypeError(
                `Invalid event source: "${source}".`
            );
        }
    }

    function validateHandler(handler) {
        if (typeof handler !== "function") {
            throw new TypeError(
                "Event handler must be a function."
            );
        }
    }

    function getListeners(type) {
        if (!listeners.has(type)) {
            listeners.set(type, new Set());
        }

        return listeners.get(type);
    }

    function removeRecord(type, record) {
        const bucket = listeners.get(type);

        if (!bucket || !bucket.delete(record)) {
            return false;
        }

        if (bucket.size === 0) {
            listeners.delete(type);
        }

        return true;
    }

    function subscribe(
        type,
        handler,
        { once = false } = {}
    ) {
        validateEventType(type);
        validateHandler(handler);

        const record = {
            handler,
            once
        };

        getListeners(type).add(record);

        let active = true;

        return function unsubscribe() {
            if (!active) {
                return false;
            }

            active = false;

            return removeRecord(
                type,
                record
            );
        };
    }

    function on(type, handler) {
        return subscribe(
            type,
            handler
        );
    }

    function once(type, handler) {
        return subscribe(
            type,
            handler,
            { once: true }
        );
    }

    function off(type, handler) {
        validateEventType(type);
        validateHandler(handler);

        const bucket = listeners.get(type);

        if (!bucket) {
            return false;
        }

        let removed = false;

        for (const record of [...bucket]) {
            if (record.handler !== handler) {
                continue;
            }

            bucket.delete(record);
            removed = true;
        }

        if (bucket.size === 0) {
            listeners.delete(type);
        }

        return removed;
    }

    function emit(
        type,
        detail = null,
        { source = "core" } = {}
    ) {
        validateEventType(type);
        validateSource(source);

        const bucket = listeners.get(type);

        if (!bucket || bucket.size === 0) {
            return 0;
        }

        const event = Object.freeze({
            type,
            source,
            detail,
            timestamp: new Date().toISOString()
        });

        let delivered = 0;

        for (const record of [...bucket]) {
            if (record.once) {
                removeRecord(
                    type,
                    record
                );
            }

            try {
                record.handler(event);
                delivered += 1;
            } catch (error) {
                console.error(
                    `Unhandled listener error for "${type}".`,
                    error
                );
            }
        }

        return delivered;
    }

    function listenerCount(type) {
        validateEventType(type);

        return listeners.get(type)?.size ?? 0;
    }

    const events = Object.freeze({
        on,
        once,
        off,
        emit,
        listenerCount
    });

    MCore.services.register(
        "events",
        events
    );
})();