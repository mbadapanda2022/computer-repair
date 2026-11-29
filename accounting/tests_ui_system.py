from pathlib import Path
import re

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.template.loader import render_to_string
from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from accounting.models import BlogCategory, BlogPost, CompanyProfile, Contact
from accounting.views.error_handlers import get_error_context

User = get_user_model()
ROOT = Path(settings.BASE_DIR)
PUBLIC = dict(
    ALLOWED_HOSTS=['testserver', 'localhost', '127.0.0.1'],
    SECURE_SSL_REDIRECT=False,
)
DASHBOARDS = {
    'dashboard/dashboard.html',
    'customer/dashboard.html',
    'dashboard/visitor_analytics.html',
}


def source(relative_path):
    return (ROOT / relative_path).read_text(encoding='utf-8')


def shipped_frontend_files():
    for directory, suffix in (
        (ROOT / 'templates', '.html'),
        (ROOT / 'static' / 'css', '.css'),
        (ROOT / 'static' / 'js', '.js'),
    ):
        for path in directory.rglob(f'*{suffix}'):
            yield path


class FrontendSourceTests(SimpleTestCase):
    def test_system_fonts_replace_remote_font_and_cdn_dependencies(self):
        forbidden = (
            'fonts.googleapis.com', 'fonts.gstatic.com',
            'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'unpkg.com',
        )
        hits = []
        for path in shipped_frontend_files():
            text = path.read_text(encoding='utf-8', errors='ignore').lower()
            for needle in forbidden:
                if needle in text:
                    hits.append(f'{path.relative_to(ROOT)}: {needle}')
        self.assertEqual(hits, [])

    def test_shared_palette_uses_teal_tokens_and_system_fonts(self):
        for name in ('portal-modern.css', 'landing-modern.css'):
            with self.subTest(stylesheet=name):
                css = source(f'static/css/{name}')
                self.assertIn('--pp-brand: #0f766e;' if name.startswith('portal')
                              else '--lp-brand: #0f766e;', css)
                self.assertIn('system-ui', css)

    def test_shipped_frontend_has_no_legacy_blue_palette(self):
        legacy = ('#0d6efd', '#0a58ca', '#6610f2', '#667eea',
                  '#764ba2', '#520dc2', '#86b7fe', '#1e3c72', '#7cc4ff',
                  '#0891b2', '#0e7490', '#3730a3', '#eef2ff', '#c7d2fe',
                  '#007bff', '#1f4e78', '#eef6ff', '#0b5ed7',
                  '#17a2b8', '#0dcaf0', '#60a5fa', '#6ea8fe', '#8bb9fe',
                  '#cfe0ff', '#1e40af', '#004085', '#0a4bb3', '#0d3b8a',
                  '#075985', '#0c4a6e', '#155e75', '#0e94a8', '#eef4ff',
                  '#f0f6ff', '#cff4fc', '#cce5ff', '#b8daff', '#e0f2fe',
                  '#dbeafe', '#cffafe', '#d1ecf1', '#bee5eb',
                  'rgba(13, 110, 253', 'rgba(13,110,253',
                  'rgba(23,162,184', 'rgba(23, 162, 184',
                  'rgba(110,168,254', 'rgba(13,60,140',
                  'rgba(0, 123, 255')
        hits = []
        for path in shipped_frontend_files():
            text = path.read_text(encoding='utf-8', errors='ignore').lower()
            for color in legacy:
                if color in text:
                    hits.append(f'{path.relative_to(ROOT)}: {color}')
        self.assertEqual(hits, [])

    def test_tom_select_states_use_the_brand_palette(self):
        css = source('static/css/portal-modern.css')
        self.assertIn('.focus .ts-control,', css)
        self.assertIn('.plugin-dropdown_input.focus .ts-dropdown .dropdown-input', css)
        self.assertIn('.ts-wrapper.multi .ts-control > div.active', css)

    def test_shells_keep_one_main_landmark_and_skip_link(self):
        for name in ('base.html', 'base_customer.html', 'base_public.html'):
            with self.subTest(template=name):
                html = source(f'templates/{name}')
                self.assertIn('class="skip-link" href="#main-content"', html)
                self.assertEqual(len(re.findall(r'<main\b', html)), 1)
                self.assertIn('id="main-content"', html)
                self.assertIn('css/portal-modern.css', html)
        tools = source('templates/tools/index.html')
        self.assertNotIn('<main', tools)
        self.assertIn('aria-label="Selected tool"', tools)
        tracking_invalid = source('templates/tracking/invalid.html')
        self.assertEqual(len(re.findall(r'<main\b', tracking_invalid)), 1)
        self.assertIn('images/favicon.png', tracking_invalid)

    def test_chart_bundle_is_loaded_only_by_dashboards(self):
        references = set()
        for path in (ROOT / 'templates').rglob('*.html'):
            text = path.read_text(encoding='utf-8', errors='ignore')
            if 'chart.umd.js' in text:
                references.add(path.relative_to(ROOT / 'templates').as_posix())
        self.assertEqual(references, DASHBOARDS)

    def test_editor_assets_are_not_global_or_loaded_for_readers(self):
        for name in ('base.html', 'base_customer.html', 'base_public.html',
                     'blog/detail.html'):
            with self.subTest(template=name):
                self.assertNotIn('ckeditor', source(f'templates/{name}').lower())
        self.assertIn('{{ form.media }}', source('templates/blog/partials/_post_form.html'))
        self.assertIn('{{ editor_form.media }}', source('templates/blog/manage_blog.html'))

    def test_reveal_content_is_visible_before_javascript_runs(self):
        css = source('static/css/landing-modern.css')
        js = source('static/js/landing-public.js')
        self.assertRegex(css, r'\.reveal\s*\{[^}]*opacity:\s*1')
        self.assertIn('classList.add("reveal-ready")', js)
        self.assertIn('prefers-reduced-motion: reduce', js)

    def test_mobile_drawer_has_keyboard_and_expanded_state_contract(self):
        js = source('static/js/app.js')
        self.assertIn("button.setAttribute('aria-expanded', String(open))", js)
        self.assertIn("event.key === 'Escape'", js)
        self.assertIn("event.key !== 'Tab'", js)
        self.assertIn('sidebar.inert = isMobile() && !open;', js)
        self.assertIn("prefersReducedMotion() ? 'auto' : 'smooth'", js)
        self.assertIn("event.target.closest('#sidebarToggleMainCustomer')", js)
        self.assertIn('lastStaffFocus = active && active !== document.body ? active : toggleBtnMain;', js)
        self.assertIn('lastCustomerFocus = active && active !== document.body ? active : mobileToggleBtn;', js)
        self.assertIn("link.matches('[data-bs-toggle=\"collapse\"]')", js)

    def test_ic_finder_state_colors_survive_dark_mode(self):
        css = source('static/css/tech-tools.css')
        for state, background, foreground in (
            ('hit', '#123d2b', '#bbf7d0'),
            ('wrong', '#4a1f25', '#fecaca'),
        ):
            with self.subTest(state=state):
                self.assertIn(f'[data-bs-theme="dark"] .ic-pin-mini.ic-{state} {{', css)
                self.assertIn(background, css)
                self.assertIn(foreground, css)

    def test_dashboard_charts_have_accessible_names(self):
        for name in DASHBOARDS:
            for canvas in re.findall(r'<canvas\b[^>]*>', source(f'templates/{name}')):
                with self.subTest(template=name, canvas=canvas):
                    self.assertIn('role="img"', canvas)
                    self.assertIn('aria-label="', canvas)

    def test_invoice_and_repair_filters_have_accessible_names(self):
        expected = {
            'sales/invoice_list.html': (
                'Search invoices', 'Filter by customer',
                'Filter by invoice status', 'Invoice date from',
                'Invoice date to', 'Reset invoice filters',
            ),
            'repairs/repair_list.html': (
                'Search repairs', 'Filter by repair status',
                'Filter by customer', 'Repair date from',
                'Repair date to', 'Reset repair filters',
            ),
        }
        for name, labels in expected.items():
            html = source(f'templates/{name}')
            for label in labels:
                with self.subTest(template=name, label=label):
                    self.assertIn(f'aria-label="{label}"', html)

    def test_error_pages_share_asset_independent_branded_shell(self):
        shell = source('templates/error_base.html')
        self.assertIn('<main class="error-card"', shell)
        self.assertIn('noindex, nofollow', shell)
        self.assertNotIn('<link rel="stylesheet"', shell)
        for code in ('400', '403', '404', '500'):
            for suffix in ('', '_public'):
                name = f'{code}{suffix}.html'
                with self.subTest(template=name):
                    self.assertIn('{% extends "error_base.html" %}',
                                  source(f'templates/{name}'))
                    html = render_to_string(name)
                    self.assertIn(f'Error {code}', html)
                    self.assertIn(f'class="error-code">{code}</p>', html)

    def test_representative_print_pages_remain_standalone(self):
        for name in ('sales/invoice_print.html', 'customer/invoice_print.html',
                     'repairs/repair_print.html'):
            with self.subTest(template=name):
                html = source(f'templates/{name}')
                self.assertIn('@media print', html)
                self.assertNotIn('{% extends', html)

    def test_error_theme_key_matches_portal(self):
        for user, key in (
            (AnonymousUser(), 'publicTheme'),
            (User(is_staff=False), 'customerTheme'),
            (User(is_staff=True), 'theme'),
        ):
            with self.subTest(theme_key=key):
                request = RequestFactory().get('/missing-ui-regression-page/')
                request.user = user
                self.assertEqual(get_error_context(request), {'theme_key': key})


@override_settings(**PUBLIC)
class ShellRenderingTests(TestCase):
    def setUp(self):
        CompanyProfile.objects.all().delete()
        CompanyProfile.objects.create(
            name='UI Test Shop', address='Test Road', phone='9876543210',
            email='support@test.example', city='Bhubaneswar', state='Odisha',
            website_url='https://test.example', whatsapp_number='919876543210',
        )

    def test_public_pages_render_without_heavy_editor_or_chart_assets(self):
        for url in ('/', '/tools/', '/blog/', '/login/'):
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 200)
                html = response.content.decode().lower()
                self.assertIn('id="main-content"', html)
                self.assertNotIn('chart.umd.js', html)
                self.assertNotIn('ckeditor', html)

    def test_public_404_uses_branded_error_shell(self):
        response = self.client.get('/missing-ui-regression-page/')
        self.assertEqual(response.status_code, 404)
        html = response.content.decode()
        self.assertIn('class="error-card"', html)
        self.assertIn('Page Not Found', html)
        self.assertIn("const themeKey = 'publicTheme';", html)

    def test_published_blog_article_does_not_load_editor_assets(self):
        category = BlogCategory.objects.create(name='Guides', slug='guides')
        author = User.objects.create_user(username='ui_author')
        post = BlogPost.objects.create(
            title='Laptop Care Guide', slug='laptop-care-guide', category=category,
            author=author, body='Keep the laptop vents clean.', status='published',
            published_at=timezone.now(),
        )
        response = self.client.get(reverse('blog:post_detail', args=[post.slug]))
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('ckeditor', response.content.decode().lower())


@override_settings(**PUBLIC)
class StaffShellRenderingTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.staff = User.objects.create_user(
            username='ui_staff', password='TestPass123!',
            is_staff=True, is_active=True,
        )

    def setUp(self):
        CompanyProfile.objects.all().delete()
        CompanyProfile.objects.create(name='UI Test Shop', phone='9876543210')
        self.client.force_login(self.staff)

    def test_staff_lists_render_without_chart_or_editor_bundle(self):
        for name in ('accounting:invoice_list', 'accounting:repair_list'):
            with self.subTest(route=name):
                response = self.client.get(reverse(name))
                self.assertEqual(response.status_code, 200)
                html = response.content.decode()
                self.assertIn('id="main-content"', html)
                self.assertNotIn('chart.umd.js', html)
                self.assertNotIn('ckeditor', html.lower())

    def test_staff_dashboard_loads_chart_bundle(self):
        response = self.client.get(reverse('accounting:dashboard'))
        self.assertEqual(response.status_code, 200)
        self.assertIn('chart.umd.js', response.content.decode())

    def test_blog_manager_preloads_editor_assets_for_htmx_forms(self):
        response = self.client.get(reverse('blog:manage_blog'))
        self.assertEqual(response.status_code, 200)
        self.assertIn('django_ckeditor_5/dist/bundle.js', response.content.decode())

    def test_blog_editor_still_receives_ckeditor_media(self):
        response = self.client.get(reverse('blog:post_create'))
        self.assertEqual(response.status_code, 200)
        self.assertIn('ckeditor', response.content.decode().lower())


@override_settings(**PUBLIC)
class CustomerShellRenderingTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.customer_user = User.objects.create_user(
            username='ui_customer', password='TestPass123!', is_active=True,
        )

    def setUp(self):
        CompanyProfile.objects.all().delete()
        CompanyProfile.objects.create(name='UI Test Shop', phone='9876543210')
        Contact.objects.create(
            contact_type='customer', name='UI Customer', phone='9876543211',
            user=self.customer_user,
        )
        self.client.force_login(self.customer_user)

    def test_customer_dashboard_and_invoices_render(self):
        dashboard = self.client.get(reverse('customer:customer_dashboard'))
        self.assertEqual(dashboard.status_code, 200)
        self.assertIn('chart.umd.js', dashboard.content.decode())
        invoices = self.client.get(reverse('customer:customer_invoices'))
        self.assertEqual(invoices.status_code, 200)
        self.assertNotIn('chart.umd.js', invoices.content.decode())
        self.assertNotIn('ckeditor', invoices.content.decode().lower())
