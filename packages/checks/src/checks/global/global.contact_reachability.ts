import { defineCheck, result } from '../../define-check';
import { CHAT_RE, EMAIL_RE, PHONE_RE } from '../../lib/text';

export default defineCheck({
  id: 'global.contact_reachability',
  category: 'trust',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 3,
  defaultEffort: 1,
  version: 1,
  title: 'A real way to reach you (email, phone or chat) is visible',
  whyItMatters:
    'A visible email, phone number or chat tells shoppers a real business stands behind the store — the cheapest trust signal there is.',
  fixGuide: {
    what: 'Show at least one direct contact method — an email address, phone/WhatsApp number or a chat widget — in the footer or header of every page.',
    why: 'Shoppers with a pre-purchase question (sizing, delivery time, compatibility) buy when they can ask; otherwise they leave. Visible contact details also reduce chargebacks.',
    steps: [
      'Decide on one support email (e.g. hello@{{storeDomain}}) and, if you can staff it, a WhatsApp or phone number.',
      'Open Online Store → Themes → Customize → Footer. Add a “Text” or “Rich text” block with “Questions? Email hello@{{storeDomain}} · WhatsApp +1 555 0100”. Link the email with mailto: and the number with tel: or a wa.me link.',
      'Optional: in the Header section of {{themeName}}, some themes offer a “Contact info” or secondary menu — add the same details there.',
      'Install Shopify Inbox (free, from the Shopify App Store) to add a chat bubble; set business hours and an away message so it never looks abandoned.',
      'Add a Contact page via Online Store → Pages with the “contact” template and link it in the footer menu.',
    ],
    freeOption:
      'A mailto: and tel: link in the footer text block, plus the free Shopify Inbox chat.',
    appOption:
      'A live chat / helpdesk app (category: customer support) unifies email, chat and social messages and lets you add FAQ answers inside the chat widget.',
    measure:
      'Pre-purchase conversations per 100 sessions (Shopify Inbox analytics) and conversion rate of sessions that chatted vs. did not.',
  },
  evaluate(ctx) {
    const page = ctx.page('home', 'mobile') ?? ctx.page('home', 'desktop');
    if (!page) return result.notDetectable('The homepage could not be captured.');

    const evidence = [];

    // Mobile footers usually collapse links into accordions, so footer links count even when
    // hidden at capture time: a shopper opens the accordion to reach them.
    const footerEl = page.footer();
    const inFooter = new Set(footerEl ? page.descendantsOf(footerEl).map((e) => e.idx) : []);
    const reachable = (e: (typeof page.elements)[number]) => e.visible || inFooter.has(e.idx);
    const mailto = page.elements.find(
      (e) => e.tag === 'a' && e.href !== undefined && /^mailto:/i.test(e.href) && reachable(e),
    );
    if (mailto)
      evidence.push(
        page.evidenceFor(mailto, `Email link found: ${mailto.href?.replace(/^mailto:/i, '')}.`),
      );

    const tel = page.elements.find(
      (e) =>
        e.tag === 'a' &&
        e.href !== undefined &&
        /^(tel:|https?:\/\/(wa\.me|api\.whatsapp\.com)\/)/i.test(e.href) &&
        reachable(e),
    );
    if (tel)
      evidence.push(page.evidenceFor(tel, `Phone/WhatsApp link found: ${tel.text || tel.href}.`));

    if (!mailto) {
      const emailText = page.elements.find(
        (e) => e.visible && EMAIL_RE.test(e.text) && e.text.length < 120,
      );
      if (emailText)
        evidence.push(
          page.evidenceFor(emailText, `Email address shown as text: “${emailText.text}”.`),
        );
    }
    if (!tel) {
      const pool = footerEl ? page.descendantsOf(footerEl) : page.elements;
      const phoneText = pool.find(
        (e) =>
          e.visible &&
          PHONE_RE.test(e.text) &&
          e.text.length < 60 &&
          /(call|phone|tel|whatsapp|\+)/i.test(e.text),
      );
      if (phoneText)
        evidence.push(
          page.evidenceFor(phoneText, `Phone number shown as text: “${phoneText.text}”.`),
        );
    }

    const chatApps = ctx.appsIn('live_chat');
    const chatWidget = page.elements.find(
      (e) =>
        e.visible &&
        e.fixedAncestor &&
        e.interactive &&
        ((e.ariaLabel !== undefined && CHAT_RE.test(e.ariaLabel)) ||
          CHAT_RE.test(e.text) ||
          e.classes.some((c) =>
            /chat|messenger|whatsapp|gorgias|tidio|intercom|crisp|zendesk|inbox/i.test(c),
          ) ||
          (e.id !== undefined &&
            /chat|messenger|whatsapp|gorgias|tidio|intercom|crisp|zendesk|inbox/i.test(e.id))),
    );
    if (chatWidget)
      evidence.push(page.evidenceFor(chatWidget, 'A chat button is visible on the page.'));
    else if (
      chatApps.length > 0 &&
      page.hasScript(/chat|gorgias|tidio|intercom|crisp|zendesk|tawk|shop_chat|inbox/i)
    ) {
      evidence.push(
        page.evidenceText(
          chatApps.map((a) => a.name).join(', '),
          `A live chat app script is loaded (${chatApps.map((a) => a.name).join(', ')}).`,
        ),
      );
    }

    if (evidence.length === 0) {
      // A linked contact page or help centre (usually with a form) is a real, if slower, route.
      const contactLink = page.elements.find(
        (e) =>
          e.tag === 'a' &&
          e.href !== undefined &&
          reachable(e) &&
          e.text.length <= 40 &&
          (/\/(pages\/)?[^/?#]*contact|\/help(\/|$)|\/support(\/|$)|\/\/(help|support)\./i.test(
            e.href,
          ) ||
            /\b(contact( us)?|help cent(er|re)|customer (service|care)|get in touch)\b/i.test(
              e.text,
            )),
      );
      if (contactLink) {
        return result.warning(
          [
            page.evidenceFor(
              contactLink,
              `A contact/help page is linked (“${contactLink.text || contactLink.href}”), but no email, phone or chat is shown directly.`,
            ),
          ],
          { summary: 'Only a contact page link; no direct email, phone or chat.', confidence: 0.8 },
        );
      }
      return result.fail(
        [
          page.evidenceMissing(
            'No email address, phone/WhatsApp number, chat widget or contact page link was found on the homepage.',
            footerEl?.box,
          ),
        ],
        { summary: 'No way to contact the store was found on the homepage.' },
      );
    }
    const methods = evidence.length;
    return result.pass(evidence, {
      summary: `${methods} contact ${methods === 1 ? 'method' : 'methods'} visible.`,
    });
  },
});
