# MSystem-M-Core
Core application skeleton for MSystem — a modular foundation providing shared architecture, data handling, navigation, UI systems, settings, security, and module integration for reusable web applications.


<Start>
# MSystem-M-Core

Core application framework for the MSystem modular software platform.

MSystem-M-Core provides the shared application architecture used by MSystem modules and products. Its purpose is to provide stable, reusable infrastructure without embedding industry-specific business logic into the core framework.

## Purpose

M-Core provides common application services that would otherwise need to be rebuilt across individual MSystem products.

Its responsibilities include:

* Application initialization
* Application shell and navigation
* Data storage and validation
* User and profile foundations
* Roles and permissions
* Settings and feature controls
* Shared UI infrastructure
* Module registration and lifecycle management
* Standardized module communication
* Notifications
* Activity and audit foundations
* Security infrastructure
* Progressive Web App support

## Architecture

MSystem is organized around a shared core and independent functional modules.

```text
MSystem
│
├── M-Core
│   └── Shared application framework
│
├── M-People
│   └── People, clients, employees, customers and organizations
│
├── M-Money
│   └── Finance, billing, payments, budgets and reporting
│
└── M-Flow
    └── Scheduling, jobs, projects, tasks and time tracking
```

M-Core provides the infrastructure required to load and coordinate modules while keeping their internal implementations independent.

Modules should communicate through defined interfaces, shared services, or application events rather than directly modifying another module's internal state.

## Core Boundary

M-Core is intentionally industry-neutral.

Business-specific concepts do not belong in the core framework.

Examples include:

* Employees
* Customers
* Clients
* Payroll
* Invoices
* Budgets
* Appointments
* Jobs
* Projects

These responsibilities belong to MSystem modules or individual products built on the platform.

M-Core should provide the infrastructure those systems depend on without implementing the business systems themselves.

## Repository Structure

```text
MSystem-M-Core/
├── index.html
├── css/
│   └── core.css
├── js/
│   └── core.js
├── assets/
│   ├── icons/
│   └── images/
├── modules/
├── .gitignore
└── README.md
```

The repository structure will expand only as new architectural requirements justify additional separation.

## Development Principles

MSystem-M-Core is being developed from the ground up as an independent framework.

Development follows several core principles:

* Keep the core independent of product-specific business logic.
* Prefer simple implementations until additional abstraction is justified.
* Keep module boundaries explicit.
* Use standardized interfaces for cross-module communication.
* Keep shared services predictable and reusable.
* Handle failure states explicitly.
* Maintain consistent naming and project conventions.
* Avoid unnecessary dependencies.
* Keep architecture understandable to developers unfamiliar with the project.

## Current Development Phase

### P0.0 — Repository/Foundation

The initial repository foundation establishes:

* Base project structure
* Application HTML entry point
* Core stylesheet
* JavaScript application entry point
* Initial `MCore` runtime object
* Application startup state
* Repository ignore rules
* Project architecture documentation

The framework currently provides only the minimum infrastructure required to initialize M-Core.

Additional systems will be introduced incrementally as development progresses.

## Next Phase

### P0.1 — Application Shell

The next development phase will establish the reusable application shell, including the initial view and navigation architecture.

## Status

Early development.

This repository contains the private development source for MSystem-M-Core.