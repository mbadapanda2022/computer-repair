// static/js/app.js
(function () {
    'use strict';

    // ================================================================
    // PORTAL DETECTION
    // ================================================================
    const hasStaffSidebar = !!document.getElementById('sidebar');
    const hasCustomerSidebar = !!document.getElementById('customer-sidebar');
    const hasPublicThemeToggle = !!document.getElementById('themeTogglePublic');

    // ================================================================
    // COMMON HELPERS
    // ================================================================
    function isMobile() {
        return window.innerWidth <= 768;
    }

    function prefersReducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function syncMobileDrawer(sidebar, backdrop, toggles) {
        const open = isMobile() && sidebar.classList.contains('show-mobile');
        backdrop.style.display = open ? 'block' : 'none';
        backdrop.setAttribute('aria-hidden', 'true');
        sidebar.inert = isMobile() && !open;
        toggles.forEach(function (button) {
            if (button) button.setAttribute('aria-expanded', String(open));
        });
    }

    function handleDrawerKeydown(event, sidebar, closeDrawer) {
        if (!isMobile() || !sidebar.classList.contains('show-mobile')) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closeDrawer(true);
            return;
        }
        if (event.key !== 'Tab') return;

        const focusable = Array.from(sidebar.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter(function (element) {
            return element.getClientRects().length > 0;
        });
        if (!focusable.length) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || !sidebar.contains(active))) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (active === last || !sidebar.contains(active))) {
            event.preventDefault();
            first.focus();
        }
    }

    // ================================================================
    // TOAST NOTIFICATIONS
    // ================================================================
    let lastToastMessage = '';
    let toastTimeout = null;
    let toastCounter = 0;

    function showToast(level, message, title) {
        if (lastToastMessage === message) return;
        lastToastMessage = message;
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => { lastToastMessage = ''; }, 1000);

        const toastContainer = document.querySelector('.toast-container');
        if (!toastContainer) return;

        const toastId = 'toast-' + Date.now() + '-' + (++toastCounter);
        const bgClass = {
            'success': 'bg-success text-white',
            'danger': 'bg-danger text-white',
            'error': 'bg-danger text-white',
            'warning': 'bg-warning text-dark',
            'info': 'bg-info text-dark',
            'secondary': 'bg-secondary text-white',
            'primary': 'bg-primary text-white',
            'dark': 'bg-dark text-white',
        }[level] || 'bg-secondary text-white';

        const toastHTML = `
        <div id="${toastId}" class="toast align-items-center ${bgClass} border-0 shadow-lg"
             role="alert" aria-live="assertive" aria-atomic="true" data-bs-delay="5000">
            <div class="d-flex align-items-center">
                <div class="toast-body"><strong class="me-2 toast-title d-none"></strong><span class="toast-message"></span></div>
                <button type="button" class="btn-close btn-close-white me-2 m-auto"
                        data-bs-dismiss="toast" aria-label="Close"></button>
            </div>
        </div>`;
        toastContainer.insertAdjacentHTML('beforeend', toastHTML);
        const toastEl = document.getElementById(toastId);
        if (!toastEl) return;
        // User-supplied text must go through textContent, never innerHTML (XSS).
        const titleEl = toastEl.querySelector('.toast-title');
        if (title) {
            titleEl.textContent = title;
            titleEl.classList.remove('d-none');
        }
        toastEl.querySelector('.toast-message').textContent = message;
        const toast = new bootstrap.Toast(toastEl, { delay: 5000, autohide: true, animation: true });
        toast.show();
        toastEl.addEventListener('hidden.bs.toast', () => {
            if (toastEl.parentNode) toastEl.remove();
        });
    }

    document.body.addEventListener('showToast', function (evt) {
        if (evt.detail && evt.detail.level && evt.detail.message) {
            showToast(evt.detail.level, evt.detail.message, evt.detail.title || '');
        }
    });
    window.showToast = showToast;


    // ================================================================
    // SEARCHABLE SELECT UPGRADE
    // ================================================================
    // Inline form partials can run before this file on a full page load, so
    // callers poll for this helper and call it once the DOM is ready. If
    // TomSelect never arrives, a native filter box keeps long lists usable.
    window.mdSearchableSelect = function (select, options) {
        if (!select || select.tomselect) return;

        function upgrade() {
            if (select.tomselect) return;
            new window.TomSelect(select, options || {});
        }

        function fallback() {
            if (select.tomselect) return;
            var id = (select.id || 'md-select') + '-native-search';
            if (document.getElementById(id)) return;
            var search = document.createElement('input');
            search.type = 'search';
            search.id = id;
            search.className = 'form-control form-control-sm mb-2';
            search.placeholder = 'Type to filter the list…';
            search.setAttribute('autocomplete', 'off');
            select.parentNode.insertBefore(search, select);
            search.addEventListener('input', function () {
                var q = search.value.trim().toLowerCase();
                Array.prototype.forEach.call(select.options, function (opt) {
                    if (!opt.value) return;
                    var text = (opt.textContent || '').toLowerCase();
                    opt.hidden = q.length > 0 && text.indexOf(q) === -1;
                });
            });
        }

        if (typeof window.TomSelect !== 'undefined') {
            upgrade();
            return;
        }
        var attempts = 0;
        var iv = setInterval(function () {
            if (typeof window.TomSelect !== 'undefined') {
                clearInterval(iv);
                upgrade();
            } else if (++attempts >= 60) {
                clearInterval(iv);
                fallback();
            }
        }, 100);
    };


    // ================================================================
    // GLOBAL HTMX PROGRESS BAR
    // ================================================================
    // One slim bar at the top for every HTMX round-trip, so long-running
    // saves look alive instead of frozen. Reference-counted because several
    // requests can overlap (e.g. row action + background table refresh).
    const htmxProgressBar = document.getElementById('htmx-progress-bar');
    let htmxActiveRequests = 0;

    function htmxProgressStart() {
        htmxActiveRequests += 1;
        if (htmxProgressBar) htmxProgressBar.classList.add('htmx-request');
    }

    function htmxProgressStop() {
        htmxActiveRequests = Math.max(0, htmxActiveRequests - 1);
        if (htmxProgressBar && htmxActiveRequests === 0) {
            htmxProgressBar.classList.remove('htmx-request');
        }
    }

    document.body.addEventListener('htmx:beforeRequest', htmxProgressStart);
    document.body.addEventListener('htmx:afterRequest', htmxProgressStop);
    document.body.addEventListener('htmx:sendError', htmxProgressStop);
    document.body.addEventListener('htmx:timeout', htmxProgressStop);

    // ================================================================
    // GLOBAL HTMX ERROR HANDLING
    // ================================================================
    // Fires when server returns 4xx/5xx
    document.body.addEventListener('htmx:responseError', function (evt) {
        const xhr = evt.detail.xhr;
        if (!xhr) return;
        const status = xhr.status;
        let msg = 'Something went wrong. Please try again.';

        if (status === 400) msg = 'Please check the form and try again.';
        else if (status === 401) msg = 'Please log in again to continue.';
        else if (status === 403) {
            msg = 'Your session expired or the page is out of date. '
                + 'Reload the page and try the action again.';
        }
        else if (status === 404) msg = 'The requested record was not found.';
        else if (status === 429) msg = 'Too many requests. Please wait a moment.';
        else if (status >= 500) msg = 'Server error. Please try again in a moment.';

        // Try to extract error from JSON or HTML response
        try {
            const ct = (xhr.getResponseHeader('Content-Type') || '').toLowerCase();
            if (ct.includes('application/json')) {
                const data = JSON.parse(xhr.responseText);
                if (data.error) msg = data.error;
                else if (data.message) msg = data.message;
            } else if (xhr.responseText && xhr.responseText.length < 300
                       && !xhr.responseText.includes('<')) {
                // Views return short plain-text reasons for 4xx responses
                // (e.g. "Insufficient stock for ...")
                msg = xhr.responseText.trim();
            }
        } catch (e) { /* ignore parse errors */ }

        showToast('danger', msg);
        console.error('[HTMX responseError]', status, evt.detail);
    });

    // Fires when the request never reaches the server (offline, dropped
    // connection). Without this the button just looked dead and staff
    // assumed the action (e.g. a delete) had gone through.
    document.body.addEventListener('htmx:sendError', function (evt) {
        showToast(
            'danger',
            'Network error — the action may not have been saved. '
            + 'Please check the record and try again.'
        );
        console.error('[HTMX sendError]', evt.detail);
    });

    // Fires when hx-request hits a timeout
    document.body.addEventListener('htmx:timeout', function (evt) {
        showToast('warning', 'Request timed out. Please try again.');
        console.warn('[HTMX timeout]', evt.detail);
    });

    // Fires on any swap — if server returned errors HTML, highlight them
    document.body.addEventListener('htmx:afterSwap', function (evt) {
        const target = evt.detail.target;
        if (!target) return;
        const firstError = target.querySelector('.is-invalid, .invalid-feedback.d-block, .alert-danger');
        if (firstError) {
            firstError.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
        }
    });

    // ================================================================
    // VALIDATION ERRORS RETURNED AS 400/422
    // ================================================================
    // Several views re-render a form/modal with field errors and status
    // 400/422. htmx does not swap error responses by default, so staff
    // only saw a generic toast and no indication of which field failed.
    // Swap rendered HTML errors in place; JSON and plain-text bodies keep
    // the default behaviour (toast via htmx:responseError).
    document.body.addEventListener('htmx:beforeSwap', function (evt) {
        const xhr = evt.detail.xhr;
        if (!xhr) return;
        const status = xhr.status;
        if (status !== 400 && status !== 422) return;

        const ct = (xhr.getResponseHeader('Content-Type') || '').toLowerCase();
        const body = (xhr.responseText || '').trim();
        if (!ct.includes('text/html') || !body) return;

        evt.detail.shouldSwap = true;
        evt.detail.isError = false;
    });

    // ================================================================
    // GLOBAL DOUBLE-SUBMIT GUARD
    // ================================================================
    // On Supabase (remote DB) a save can take seconds. Without a guard a
    // double-click sent two POSTs and created duplicate payments/invoices.
    // The submit button is only made inert visually — disabling it would
    // drop its name/value from the payload.
    function setFormBusy(elt, busy) {
        if (!elt || !elt.querySelectorAll) return;
        elt.querySelectorAll('button[type="submit"]').forEach(function (btn) {
            btn.classList.toggle('disabled', busy);
            btn.style.pointerEvents = busy ? 'none' : '';
            if (busy) btn.setAttribute('aria-disabled', 'true');
            else btn.removeAttribute('aria-disabled');
        });
    }

    document.body.addEventListener('htmx:beforeRequest', function (evt) {
        const elt = evt.detail.elt;
        const config = evt.detail.requestConfig || {};
        const verb = (config.verb || 'get').toLowerCase();
        if (verb === 'get' || !elt || !elt.dataset) return;

        if (elt.dataset.htmxInflight === '1') {
            // The progress listener above already counted this event; undo it
            // because no request will be sent (no afterRequest will fire).
            htmxProgressStop();
            // Stop later beforeRequest listeners (per-form spinners) too: they
            // would show a spinner that no afterRequest ever clears.
            evt.stopImmediatePropagation();
            evt.preventDefault();
            return;
        }
        elt.dataset.htmxInflight = '1';
        setFormBusy(elt, true);
    });

    function clearInflight(evt) {
        const elt = evt.detail && evt.detail.elt;
        if (!elt || !elt.dataset || elt.dataset.htmxInflight !== '1') return;
        delete elt.dataset.htmxInflight;
        setFormBusy(elt, false);
    }

    document.body.addEventListener('htmx:afterRequest', clearInflight);

    // ================================================================
    // HTMX: HANDLE HX-TRIGGER HEADER
    // ================================================================
    document.addEventListener('htmx:afterRequest', function (evt) {
        const xhr = evt.detail.xhr;
        if (!xhr) return;
        const triggerHeader = xhr.getResponseHeader('HX-Trigger');
        if (!triggerHeader) return;
        try {
            let data;
            if (triggerHeader.startsWith('{') || triggerHeader.startsWith('[')) {
                data = JSON.parse(triggerHeader);
            } else {
                data = { event: triggerHeader };
            }
            if (data.showToast) {
                showToast(
                    data.showToast.level || 'info',
                    data.showToast.message || '',
                    data.showToast.title || ''
                );
            }
            if (data.closeModal) {
                // Listeners live on document.body; dispatching on document
                // never reaches them (CustomEvent does not propagate down),
                // which left the save modal open after a successful save —
                // staff assumed it failed and saved the payment twice.
                document.body.dispatchEvent(new CustomEvent('closeModal'));
            }
            if (data.redirect) window.location.href = data.redirect;
            if (data.event) document.dispatchEvent(new CustomEvent(data.event, { detail: data.detail || {} }));
            for (const [key, value] of Object.entries(data)) {
                if (key !== 'showToast' && key !== 'closeModal' && key !== 'redirect' && key !== 'event') {
                    document.dispatchEvent(new CustomEvent(key, { detail: value }));
                }
            }
        } catch (e) {
            document.dispatchEvent(new CustomEvent(triggerHeader));
        }
    });

    // ================================================================
    // HTMX: SMOOTH SCROLL AFTER SWAP
    // ================================================================
    document.addEventListener('htmx:afterSwap', function (evt) {
        const target = evt.detail.target;
        if (target) {
            const firstError = target.querySelector('.is-invalid, .invalid-feedback');
            if (firstError) firstError.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
        }
    });

    // ================================================================
    // CSRF TOKEN
    // ================================================================
    document.addEventListener('DOMContentLoaded', function () {
        const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
        if (csrfToken) {
            document.body.addEventListener('htmx:configRequest', function (evt) {
                evt.detail.headers['X-CSRFToken'] = csrfToken;
            });
        }
    });

    // ================================================================
    // MAIN MODAL HANDLING
    // ================================================================
    const mainModalEl = document.getElementById('mainModal');

    if (mainModalEl) {
        document.body.addEventListener('htmx:afterSwap', function (evt) {
            const target = evt.detail && evt.detail.target;
            if (!target || target.id !== 'mainModalContent') return;
            const html = (target.innerHTML || '').trim();
            if (!html) return;
            let modal = bootstrap.Modal.getInstance(mainModalEl);
            if (!modal) modal = new bootstrap.Modal(mainModalEl, { backdrop: 'static', keyboard: true });
            modal.show();
        });
    }

    document.body.addEventListener('closeModal', function () {
        if (mainModalEl) {
            const modal = bootstrap.Modal.getInstance(mainModalEl);
            if (modal) modal.hide();
        }
    });

    // ================================================================
    // QUICK ADD MODAL
    // ================================================================
    const quickAddModalEl = document.getElementById('quickAddModal');

    if (quickAddModalEl) {
        document.body.addEventListener('htmx:afterSwap', function (evt) {
            if (evt.detail.target.id === 'quickAddModalContent') {
                if (mainModalEl) {
                    const mainModal = bootstrap.Modal.getInstance(mainModalEl);
                    if (mainModal) mainModal.hide();
                }
                setTimeout(function () {
                    let modal = bootstrap.Modal.getInstance(quickAddModalEl);
                    if (!modal) modal = new bootstrap.Modal(quickAddModalEl, { backdrop: 'static', keyboard: true });
                    modal.show();
                    const backdrop = document.querySelector('.modal-backdrop');
                    if (backdrop) backdrop.style.zIndex = '1055';
                }, 50);
            }
        });
    }

    document.body.addEventListener('closeModal', function () {
        if (quickAddModalEl) {
            const modal = bootstrap.Modal.getInstance(quickAddModalEl);
            if (modal) modal.hide();
        }
        if (mainModalEl) mainModalEl.style.display = 'none';
        document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
        document.body.classList.remove('modal-open');
        document.body.style.overflow = '';
    });

    // ================================================================
    // STAFF SIDEBAR
    // ================================================================
    if (hasStaffSidebar) {
        const sidebar = document.getElementById('sidebar');
        const toggleBtn = document.getElementById('sidebarToggle');
        const toggleBtnMain = document.getElementById('sidebarToggleMain');

        // Create mobile backdrop
        let mobileBackdrop = document.getElementById('sidebar-backdrop');
        if (!mobileBackdrop) {
            mobileBackdrop = document.createElement('div');
            mobileBackdrop.id = 'sidebar-backdrop';
            mobileBackdrop.className = 'sidebar-backdrop';
            mobileBackdrop.style.display = 'none';
            document.body.appendChild(mobileBackdrop);
        }
        let lastStaffFocus = null;

        function syncStaffDrawer() {
            syncMobileDrawer(sidebar, mobileBackdrop, [toggleBtnMain]);
        }

        function closeStaffMobile(returnFocus) {
            if (!isMobile()) return;
            sidebar.classList.remove('show-mobile');
            localStorage.setItem('mobileSidebarOpen', 'false');
            syncStaffDrawer();
            if (returnFocus && lastStaffFocus) lastStaffFocus.focus();
        }

        function toggleSidebarStaff() {
            if (!sidebar) return;
            const icon = document.getElementById('toggle-icon');
            if (isMobile()) {
                const opening = !sidebar.classList.contains('show-mobile');
                if (opening) {
                    const active = document.activeElement;
                    lastStaffFocus = active && active !== document.body ? active : toggleBtnMain;
                }
                sidebar.classList.toggle('show-mobile');
                localStorage.setItem('mobileSidebarOpen', String(opening));
                syncStaffDrawer();
                if (icon) {
                    icon.classList.remove('bi-chevron-double-right');
                    icon.classList.add('bi-chevron-double-left');
                }
            } else {
                sidebar.classList.toggle('collapsed');
                localStorage.setItem('sidebarCollapsed', sidebar.classList.contains('collapsed'));
                if (icon) {
                    if (sidebar.classList.contains('collapsed')) {
                        icon.classList.remove('bi-chevron-double-left');
                        icon.classList.add('bi-chevron-double-right');
                    } else {
                        icon.classList.remove('bi-chevron-double-right');
                        icon.classList.add('bi-chevron-double-left');
                    }
                }
            }
        }

        function restoreSidebarStaff() {
            if (!sidebar) return;
            const icon = document.getElementById('toggle-icon');
            if (isMobile()) {
                const mobileOpen = localStorage.getItem('mobileSidebarOpen') === 'true';
                if (mobileOpen) {
                    sidebar.classList.add('show-mobile');
                    mobileBackdrop.style.display = 'block';
                } else {
                    sidebar.classList.remove('show-mobile');
                    mobileBackdrop.style.display = 'none';
                }
                sidebar.classList.remove('collapsed');
                if (icon) {
                    icon.classList.remove('bi-chevron-double-right');
                    icon.classList.add('bi-chevron-double-left');
                }
            } else {
                const isCollapsed = localStorage.getItem('sidebarCollapsed') === 'true';
                if (isCollapsed) sidebar.classList.add('collapsed');
                else sidebar.classList.remove('collapsed');
                sidebar.classList.remove('show-mobile');
                mobileBackdrop.style.display = 'none';
                if (icon) {
                    if (sidebar.classList.contains('collapsed')) {
                        icon.classList.remove('bi-chevron-double-left');
                        icon.classList.add('bi-chevron-double-right');
                    } else {
                        icon.classList.remove('bi-chevron-double-right');
                        icon.classList.add('bi-chevron-double-left');
                    }
                }
            }
        }

        if (toggleBtn) toggleBtn.addEventListener('click', toggleSidebarStaff);
        if (toggleBtnMain) toggleBtnMain.addEventListener('click', toggleSidebarStaff);
        if (mobileBackdrop) {
            mobileBackdrop.addEventListener('click', function() {
                closeStaffMobile(false);
            });
        }
        if (sidebar) {
            sidebar.querySelectorAll('.nav-link').forEach(function (link) {
                link.addEventListener('click', function () {
                    if (link.matches('[data-bs-toggle="collapse"]')) return;
                    closeStaffMobile(false);
                });
            });
        }
        document.addEventListener('keydown', function (event) {
            handleDrawerKeydown(event, sidebar, closeStaffMobile);
        });
        window.addEventListener('resize', function () {
            restoreSidebarStaff();
            syncStaffDrawer();
        });
        restoreSidebarStaff();
        syncStaffDrawer();
    }

    // ================================================================
    // CUSTOMER SIDEBAR
    // ================================================================
    if (hasCustomerSidebar) {
        const sidebar = document.getElementById('customer-sidebar');
        const toggleBtn = document.getElementById('sidebarToggleCustomer');
        const mobileToggleBtn = document.getElementById('sidebarToggleMainCustomer');

        // Create mobile backdrop
        let customerBackdrop = document.getElementById('customer-sidebar-backdrop');
        if (!customerBackdrop) {
            customerBackdrop = document.createElement('div');
            customerBackdrop.id = 'customer-sidebar-backdrop';
            customerBackdrop.className = 'sidebar-backdrop';
            customerBackdrop.style.display = 'none';
            document.body.appendChild(customerBackdrop);
        }
        let lastCustomerFocus = null;

        function syncCustomerDrawer() {
            syncMobileDrawer(sidebar, customerBackdrop, [mobileToggleBtn]);
        }

        function toggleSidebarCustomer() {
            if (!sidebar) return;
            const icon = document.getElementById('toggle-icon-customer');
            if (isMobile()) {
                const opening = !sidebar.classList.contains('show-mobile');
                if (opening) {
                    const active = document.activeElement;
                    lastCustomerFocus = active && active !== document.body ? active : mobileToggleBtn;
                }
                sidebar.classList.toggle('show-mobile');
                localStorage.setItem('customerMobileSidebarOpen', String(opening));
                syncCustomerDrawer();
                if (icon) {
                    icon.classList.remove('bi-chevron-double-right');
                    icon.classList.add('bi-chevron-double-left');
                }
            } else {
                sidebar.classList.toggle('collapsed');
                localStorage.setItem('customerSidebarCollapsed', sidebar.classList.contains('collapsed'));
                if (icon) {
                    if (sidebar.classList.contains('collapsed')) {
                        icon.classList.remove('bi-chevron-double-left');
                        icon.classList.add('bi-chevron-double-right');
                    } else {
                        icon.classList.remove('bi-chevron-double-right');
                        icon.classList.add('bi-chevron-double-left');
                    }
                }
            }
        }

        function restoreSidebarCustomer() {
            if (!sidebar) return;
            const icon = document.getElementById('toggle-icon-customer');
            if (isMobile()) {
                const mobileOpen = localStorage.getItem('customerMobileSidebarOpen') === 'true';
                if (mobileOpen) {
                    sidebar.classList.add('show-mobile');
                    customerBackdrop.style.display = 'block';
                } else {
                    sidebar.classList.remove('show-mobile');
                    customerBackdrop.style.display = 'none';
                }
                sidebar.classList.remove('collapsed');
                if (icon) {
                    icon.classList.remove('bi-chevron-double-right');
                    icon.classList.add('bi-chevron-double-left');
                }
            } else {
                const isCollapsed = localStorage.getItem('customerSidebarCollapsed') === 'true';
                if (isCollapsed) sidebar.classList.add('collapsed');
                else sidebar.classList.remove('collapsed');
                sidebar.classList.remove('show-mobile');
                customerBackdrop.style.display = 'none';
                if (icon) {
                    if (sidebar.classList.contains('collapsed')) {
                        icon.classList.remove('bi-chevron-double-left');
                        icon.classList.add('bi-chevron-double-right');
                    } else {
                        icon.classList.remove('bi-chevron-double-right');
                        icon.classList.add('bi-chevron-double-left');
                    }
                }
            }
        }

        function closeCustomerMobile(returnFocus) {
            if (sidebar && isMobile()) {
                sidebar.classList.remove('show-mobile');
                localStorage.setItem('customerMobileSidebarOpen', 'false');
                syncCustomerDrawer();
                const icon = document.getElementById('toggle-icon-customer');
                if (icon) {
                    icon.classList.remove('bi-chevron-double-right');
                    icon.classList.add('bi-chevron-double-left');
                }
                if (returnFocus && lastCustomerFocus) lastCustomerFocus.focus();
            }
        }

        if (toggleBtn) toggleBtn.addEventListener('click', toggleSidebarCustomer);
        if (mobileToggleBtn) mobileToggleBtn.addEventListener('click', toggleSidebarCustomer);
        if (sidebar) {
            sidebar.querySelectorAll('.nav-link').forEach(link => link.addEventListener('click', function () { closeCustomerMobile(false); }));
        }
        if (customerBackdrop) {
            customerBackdrop.addEventListener('click', function () { closeCustomerMobile(false); });
        }
        const pageWrapper = document.getElementById('page-content-wrapper');
        if (pageWrapper) pageWrapper.addEventListener('click', function (event) {
            if (event.target.closest('#sidebarToggleMainCustomer')) return;
            closeCustomerMobile(false);
        });
        document.addEventListener('keydown', function (event) {
            handleDrawerKeydown(event, sidebar, closeCustomerMobile);
        });
        window.addEventListener('resize', function () {
            restoreSidebarCustomer();
            syncCustomerDrawer();
        });
        restoreSidebarCustomer();
        syncCustomerDrawer();
    }

    // ================================================================
    // THEME TOGGLES
    // ================================================================
    if (hasStaffSidebar) {
        const htmlEl = document.documentElement;
        const themeToggle = document.getElementById('themeToggle');
        const themeIcon = document.getElementById('themeIcon');

        function setThemeStaff(theme) {
            htmlEl.setAttribute('data-bs-theme', theme);
            if (themeIcon) {
                if (theme === 'dark') {
                    themeIcon.classList.remove('bi-moon-fill');
                    themeIcon.classList.add('bi-sun-fill');
                } else {
                    themeIcon.classList.remove('bi-sun-fill');
                    themeIcon.classList.add('bi-moon-fill');
                }
            }
            localStorage.setItem('theme', theme);
        }
        function toggleThemeStaff() {
            setThemeStaff(htmlEl.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark');
        }
        if (themeToggle) themeToggle.addEventListener('click', toggleThemeStaff);
        setThemeStaff(localStorage.getItem('theme') || 'light');
    }

    if (hasCustomerSidebar) {
        const htmlEl = document.documentElement;
        const themeToggle = document.getElementById('themeToggleCustomer');
        const themeIcon = document.getElementById('themeIconCustomer');

        function setThemeCustomer(theme) {
            htmlEl.setAttribute('data-bs-theme', theme);
            if (themeIcon) {
                if (theme === 'dark') {
                    themeIcon.classList.remove('bi-moon-fill');
                    themeIcon.classList.add('bi-sun-fill');
                } else {
                    themeIcon.classList.remove('bi-sun-fill');
                    themeIcon.classList.add('bi-moon-fill');
                }
            }
            localStorage.setItem('customerTheme', theme);
        }
        function toggleThemeCustomer() {
            setThemeCustomer(htmlEl.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark');
        }
        if (themeToggle) themeToggle.addEventListener('click', toggleThemeCustomer);
        setThemeCustomer(localStorage.getItem('customerTheme') || 'light');
    }

    if (hasPublicThemeToggle) {
        const htmlEl = document.documentElement;
        const themeToggle = document.getElementById('themeTogglePublic');
        const themeIcon = document.getElementById('themeIconPublic');

        function setThemePublic(theme) {
            htmlEl.setAttribute('data-bs-theme', theme);
            if (themeIcon) {
                if (theme === 'dark') {
                    themeIcon.classList.remove('bi-moon-fill');
                    themeIcon.classList.add('bi-sun-fill');
                } else {
                    themeIcon.classList.remove('bi-sun-fill');
                    themeIcon.classList.add('bi-moon-fill');
                }
            }
            localStorage.setItem('publicTheme', theme);
        }
        function toggleThemePublic() {
            setThemePublic(htmlEl.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark');
        }
        if (themeToggle) themeToggle.addEventListener('click', toggleThemePublic);
        setThemePublic(localStorage.getItem('publicTheme') || 'light');
    }

    // ================================================================
    // KEYBOARD SHORTCUTS
    // ================================================================
    document.addEventListener('keydown', function (e) {
        if (e.ctrlKey && e.shiftKey && (e.key === 's' || e.key === 'S')) {
            e.preventDefault();
            if (hasStaffSidebar) document.getElementById('sidebarToggle')?.click();
            else if (hasCustomerSidebar) document.getElementById('sidebarToggleCustomer')?.click();
        }
        if (e.ctrlKey && e.shiftKey && (e.key === 't' || e.key === 'T')) {
            e.preventDefault();
            if (hasStaffSidebar) document.getElementById('themeToggle')?.click();
            else if (hasCustomerSidebar) document.getElementById('themeToggleCustomer')?.click();
            else if (hasPublicThemeToggle) document.getElementById('themeTogglePublic')?.click();
        }
        if (e.key === 'Escape') {
            const openModal = document.querySelector('.modal.show');
            if (openModal) {
                const modal = bootstrap.Modal.getInstance(openModal);
                if (modal) modal.hide();
            }
        }
    });

    // ================================================================
    // STAFF QUICK KEYS — Tally-style single-key navigation
    // (press ? anywhere for the full list; sidebar shows the key on
    // every item it covers)
    // ================================================================
    const QUICK_KEYS = {
        'd': ['/dashboard/', 'Dashboard'],
        'w': ['/analytics/visitors/', 'Visitors'],
        'a': ['/sales/create/', 'New Invoice'],
        's': ['/sales/', 'Sales / Invoices'],
        'q': ['/credit-notes/', 'Credit Notes'],
        'b': ['/purchases/create/', 'New Purchase'],
        'u': ['/purchases/', 'Purchases'],
        'p': ['/payments/create/', 'New Payment'],
        'l': ['/payments/', 'Payments'],
        'r': ['/repairs/create/', 'New Repair'],
        'o': ['/repairs/', 'Repairs'],
        'j': ['/journals/create/', 'New Journal'],
        'k': ['/cash-book/', 'Cash Book'],
        'g': ['/bank/accounts/', 'Bank Accounts'],
        'c': ['/contacts/', 'Contacts'],
        'i': ['/products/', 'Inventory'],
        't': ['/stock/dashboard/', 'Stock Dashboard'],
        'h': ['/stock/adjustment/', 'Stock History'],
        'n': ['/notifications/', 'Notifications'],
        'e': ['/settings/', 'Settings'],
        'm': ['/messages/', 'Messages'],
    };
    const COMBO_KEYS = {
        '/': 'Open search',
        'Ctrl+K': 'Open search',
        'Ctrl+Shift+S': 'Collapse / expand sidebar',
        'Ctrl+Shift+T': 'Switch light / dark theme',
        'Esc': 'Close any popup',
    };

    if (hasStaffSidebar) {
        // Small key badge on every sidebar item that has a shortcut
        const keyByUrl = {};
        Object.keys(QUICK_KEYS).forEach(function (key) {
            keyByUrl[QUICK_KEYS[key][0]] = key;
        });
        document.querySelectorAll('#sidebar a.nav-link').forEach(function (a) {
            const key = keyByUrl[a.getAttribute('href')];
            if (!key) return;
            const badge = document.createElement('kbd');
            badge.className = 'sidebar-key';
            badge.textContent = key.toUpperCase();
            badge.setAttribute('aria-hidden', 'true');
            a.appendChild(badge);
        });

        function openQuickKeyHelp() {
            let modalEl = document.getElementById('quickKeyHelp');
            if (!modalEl) {
                modalEl = document.createElement('div');
                modalEl.id = 'quickKeyHelp';
                modalEl.className = 'modal fade';
                modalEl.tabIndex = -1;
                modalEl.setAttribute('aria-hidden', 'true');
                const rows = Object.keys(QUICK_KEYS).map(function (key) {
                    return '<tr><td><kbd>' + key.toUpperCase() + '</kbd></td><td>' +
                        QUICK_KEYS[key][1] + '</td></tr>';
                }).join('');
                const comboRows = Object.keys(COMBO_KEYS).map(function (key) {
                    return '<tr><td><kbd>' + key + '</kbd></td><td>' +
                        COMBO_KEYS[key] + '</td></tr>';
                }).join('');
                modalEl.innerHTML =
                    '<div class="modal-dialog modal-dialog-centered modal-lg"><div class="modal-content">' +
                    '<div class="modal-header py-2"><h6 class="modal-title"><i class="bi bi-keyboard me-2"></i>Keyboard Shortcuts</h6>' +
                    '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div>' +
                    '<div class="modal-body"><div class="row g-4">' +
                    '<div class="col-6"><div class="text-muted small text-uppercase mb-2">Go to / open (press the key)</div>' +
                    '<table class="table table-sm mb-0 quick-key-table"><tbody>' + rows + '</tbody></table></div>' +
                    '<div class="col-6"><div class="text-muted small text-uppercase mb-2">Other keys</div>' +
                    '<table class="table table-sm mb-0 quick-key-table"><tbody>' + comboRows + '</tbody></table>' +
                    '<div class="alert alert-info small mt-3 mb-0">Short keys work only when you are <b>not typing</b> in a field. Press <kbd>?</kbd> anytime to open this list.</div></div>' +
                    '</div></div></div></div>';
                document.body.appendChild(modalEl);
            }
            new bootstrap.Modal(modalEl).show();
        }

        document.addEventListener('keydown', function (e) {
            if (e.ctrlKey || e.altKey || e.metaKey) return;
            const t = e.target;
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
                      t.tagName === 'SELECT' || t.isContentEditable)) return;
            // Never jump pages while a popup is open — Esc closes it first.
            if (document.querySelector('.modal.show')) return;

            if (e.key === '?') {
                e.preventDefault();
                openQuickKeyHelp();
                return;
            }
            if (e.key === '/') {
                const input = document.getElementById('global-search-input');
                const wrapper = document.getElementById('global-search-wrapper');
                if (input && wrapper) {
                    e.preventDefault();
                    wrapper.classList.remove('search-closed');
                    input.focus();
                    input.select();
                }
                return;
            }
            const entry = QUICK_KEYS[e.key.toLowerCase()];
            if (entry) {
                e.preventDefault();
                window.location.href = entry[0];
            }
        });
    }

    // ================================================================
    // NOTIFICATION COUNT REFRESH
    // ================================================================
    // Fired by mark-read / mark-all-read / delete actions via HTMX
    // `hx-on::after-request`. Instantly updates all badge counters
    // (sidebar + navbar) across both staff and customer portals.
    // ================================================================
    document.body.addEventListener('notificationCountChanged', function () {
        // Refresh all badge wrappers (HTMX will re-fetch count)
        var badgeIds = [
            'sidebar-notif-badge',
            'notificationCount',
            'customer-sidebar-notif-badge',
        ];
        badgeIds.forEach(function (id) {
            var el = document.getElementById(id);
            if (el) htmx.trigger(el, 'load');
        });

        // Refresh the dropdown (list of latest notifications)
        var dropdown = document.getElementById('notification-dropdown');
        if (dropdown) htmx.trigger(dropdown, 'load');
    });

    // ---- Open WhatsApp when an estimate is dispatched via WhatsApp ----
    document.addEventListener('openWhatsApp', function (evt) {
        const url = evt.detail;
        if (!url || typeof url !== 'string') return;
        window.open(url, '_blank', 'noopener,noreferrer');
    });

    // ================================================================
    // GLOBAL SEARCH - Vanilla JS (no HTMX)
    // ================================================================
    const searchWrapper = document.getElementById('global-search-wrapper');
    const searchInput = document.getElementById('global-search-input');
    const searchResults = document.getElementById('global-search-results');
    const searchSpinner = document.getElementById('global-search-spinner');

    if (searchWrapper && searchInput && searchResults) {
        let debounceTimer = null;
        let lastQuery = '';
        let abortController = null;

        function showResults() {
            searchWrapper.classList.remove('search-closed');
        }

        function hideResults() {
            searchWrapper.classList.add('search-closed');
        }

        function doSearch(q) {
            if (abortController) abortController.abort();
            abortController = new AbortController();

            if (searchSpinner) searchSpinner.style.display = 'inline-block';

            fetch('/search/?q=' + encodeURIComponent(q), {
                signal: abortController.signal,
                headers: { 'X-Requested-With': 'XMLHttpRequest' }
            })
                .then(function (response) {
                    if (!response.ok) throw new Error('HTTP ' + response.status);
                    return response.text();
                })
                .then(function (html) {
                    searchResults.innerHTML = html;
                    showResults();
                })
                .catch(function (err) {
                    if (err.name === 'AbortError') return;
                    console.error('Search error:', err);
                    searchResults.innerHTML =
                        '<div class="global-search-empty text-danger">Search failed: ' +
                        err.message + '</div>';
                    showResults();
                })
                .finally(function () {
                    if (searchSpinner) searchSpinner.style.display = 'none';
                });
        }

        searchInput.addEventListener('input', function () {
            const q = this.value.trim();
            clearTimeout(debounceTimer);

            if (q.length < 2) {
                searchResults.innerHTML = '';
                hideResults();
                lastQuery = '';
                return;
            }

            if (q === lastQuery) return;

            debounceTimer = setTimeout(function () {
                lastQuery = q;
                doSearch(q);
            }, 300);
        });

        searchInput.addEventListener('focus', function () {
            showResults();
        });

        searchInput.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                hideResults();
                searchInput.blur();
            }
        });

        searchInput.addEventListener('keydown', function (e) {
            const items = searchResults.querySelectorAll('.global-search-item');
            if (!items.length) return;

            const current = searchResults.querySelector('.global-search-item.kb-active');
            let idx = Array.from(items).indexOf(current);

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (current) current.classList.remove('kb-active');
                idx = (idx + 1) % items.length;
                items[idx].classList.add('kb-active');
                items[idx].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (current) current.classList.remove('kb-active');
                idx = idx <= 0 ? items.length - 1 : idx - 1;
                items[idx].classList.add('kb-active');
                items[idx].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
                if (current) {
                    e.preventDefault();
                    current.click();
                    hideResults();
                    searchInput.blur();
                }
            }
        });

        document.addEventListener('click', function (e) {
            if (!searchWrapper.contains(e.target)) {
                hideResults();
            }
        });

        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
                e.preventDefault();
                searchWrapper.classList.remove('search-closed');
                searchInput.focus();
                searchInput.select();
            }
        });
    }

    // ================================================================
    // SIDEBAR DRAG-RESIZE (Staff + Customer)
    // ================================================================
    function setupSidebarResize(sidebar, opts) {
        if (!sidebar) return;

        let handle = sidebar.querySelector('.sidebar-resize-handle');
        if (!handle) {
            handle = document.createElement('div');
            handle.className = 'sidebar-resize-handle';
            handle.setAttribute('title', 'Drag to resize - Double-click to reset');
            sidebar.appendChild(handle);
        }

        const minWidth = opts.min || 50;
        const maxWidth = opts.max || 420;
        const narrowBreakpoint = 120;
        const storageKey = opts.storageKey;

        function applyWidth(px) {
            const w = Math.max(minWidth, Math.min(maxWidth, Math.round(px)));
            sidebar.style.setProperty('width', w + 'px', 'important');
            sidebar.style.setProperty('min-width', w + 'px', 'important');
            sidebar.style.setProperty('max-width', w + 'px', 'important');
            sidebar.classList.toggle('narrow', w < narrowBreakpoint);
        }

        function clearInlineWidth() {
            sidebar.style.removeProperty('width');
            sidebar.style.removeProperty('min-width');
            sidebar.style.removeProperty('max-width');
            sidebar.classList.remove('narrow');
        }

        if (!isMobile() && !sidebar.classList.contains('collapsed')) {
            const saved = parseInt(localStorage.getItem(storageKey) || '0', 10);
            if (saved >= minWidth && saved <= maxWidth) applyWidth(saved);
        }

        let resizing = false;
        let startX = 0;
        let startW = 0;

        handle.addEventListener('mousedown', function (e) {
            if (isMobile()) return;
            if (sidebar.classList.contains('collapsed')) return;
            e.preventDefault();
            e.stopPropagation();
            resizing = true;
            startX = e.clientX;
            startW = sidebar.getBoundingClientRect().width;
            sidebar.classList.add('resizing');
            handle.classList.add('resizing');
            document.body.classList.add('sidebar-resizing');
        });

        document.addEventListener('mousemove', function (e) {
            if (!resizing) return;
            applyWidth(startW + (e.clientX - startX));
        });

        document.addEventListener('mouseup', function () {
            if (!resizing) return;
            resizing = false;
            sidebar.classList.remove('resizing');
            handle.classList.remove('resizing');
            document.body.classList.remove('sidebar-resizing');

            const w = parseInt(sidebar.style.width, 10);
            if (w >= minWidth && w <= maxWidth) {
                localStorage.setItem(storageKey, w);
            }
        });

        handle.addEventListener('dblclick', function (e) {
            e.preventDefault();
            e.stopPropagation();
            localStorage.removeItem(storageKey);
            clearInlineWidth();
        });

        let lastCollapsedState = sidebar.classList.contains('collapsed');
        const mo = new MutationObserver(function () {
            if (resizing) return;
            const isCollapsedNow = sidebar.classList.contains('collapsed');
            if (isCollapsedNow === lastCollapsedState) return;
            lastCollapsedState = isCollapsedNow;

            if (isCollapsedNow) {
                const w = parseInt(sidebar.style.width, 10);
                if (w && w >= minWidth && w <= maxWidth) {
                    localStorage.setItem(storageKey, w);
                }
                clearInlineWidth();
            } else if (!isMobile()) {
                const saved = parseInt(localStorage.getItem(storageKey) || '0', 10);
                if (saved >= minWidth && saved <= maxWidth) applyWidth(saved);
            } else {
                clearInlineWidth();
            }
        });
        mo.observe(sidebar, { attributes: true, attributeFilter: ['class'] });

        window.addEventListener('resize', function () {
            if (isMobile()) clearInlineWidth();
        });
    }

    if (hasStaffSidebar) {
        setupSidebarResize(document.getElementById('sidebar'), {
            min: 50,
            max: 420,
            storageKey: 'staffSidebarWidth'
        });
    }

    if (hasCustomerSidebar) {
        setupSidebarResize(document.getElementById('customer-sidebar'), {
            min: 50,
            max: 420,
            storageKey: 'customerSidebarWidth'
        });
    }

})();