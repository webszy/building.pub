<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.privacy)
</script>

<template>
  <UiPolicyDocument page="/privacy">
    <p>An independent developer based in Hong Kong operates building.pub. In this policy, “we” means the operator responsible for your personal data. You can browse the directory and <a href="#requests">make a privacy request</a> without an account.</p>
    <p>We review recommendations from creators and other people. We also find projects through public sources. A project may credit you by name before you have ever visited building.pub.</p>
    <nav aria-label="In this policy" class="border-catalog-border my-6 flex flex-wrap gap-x-5 gap-y-2 border-y py-4 text-sm">
      <a href="#collection">Data we use</a>
      <a href="#public">Public listings</a>
      <a href="#cookies">Cookies</a>
      <a href="#sharing">Who receives data</a>
      <a href="#retention">Retention</a>
      <a href="#requests">Your rights</a>
    </nav>

    <h2 id="collection">What we collect and why</h2>
    <ul>
      <li><strong>Visits.</strong> Our hosting and security services process network and request information such as your IP address, browser, requested path and time to deliver pages, diagnose failures and limit abuse. We use a digest of the IP address for submission rate limits. Cloudflare’s country code helps us determine tracking defaults. We keep the resulting choices without adding your country or IP address to the preference record.</li>
      <li><strong>Accounts.</strong> Clerk handles sign-in. We use identifiers, email and verification status, available names, username, profile image, account status and activity timestamps to maintain your account, check access and prevent misuse. Your sign-in details do not automatically become a public builder profile.</li>
      <li><strong>Submissions and claims.</strong> We receive the listing details, public links, your relationship to the listing, supporting evidence and replies you provide, including through an agent. We use these to check accuracy, verify authority, resolve disputes and communicate decisions. A contact email on the submission form is optional.</li>
      <li><strong>Support and privacy requests.</strong> We use your contact details, correspondence and information needed to verify your request to investigate and respond. Please share only what we need.</li>
    </ul>
    <p>Providing information is voluntary. Without the required fields we may be unable to create an account, review a submission, grant access or verify a request. Guests can track a submission with a private receipt code. We store a digest and cannot recover a lost code.</p>
    <p>You must be at least 18 to register, submit or claim a listing. We ask you to confirm this without collecting your date of birth or an identity document through that check. Contact us if you believe a child has provided personal data.</p>

    <h2 id="public">What becomes public</h2>
    <p>Project pages can include a name, website, description, category, stage, logo, images and verified credits. Sources include official websites, repositories, app stores and public announcements. We may show a publicly credited name and source link after review. Publishing an individual profile requires identity verification and the person’s separate consent.</p>
    <p>A public profile may show your name, avatar, biography, links and associated projects. Visitors and search engines can read public pages and their metadata. The site’s display data includes public text and images. Our <NuxtLink to="/mcp">versioned API and MCP tools</NuxtLink> share basic directory facts, links and any independently written editorial summaries. We exclude submitted descriptions, biographies and images from those tools. Other sites and search engines may retain copies after a page changes.</p>
    <p>We keep private review evidence, contact fields, messages and reviewer notes out of public listings. Only the operator and a limited number of authorized administrators may review them, with technical providers processing data as needed to run the service.</p>

    <h2 id="messages">Service emails</h2>
    <p>We use email for sign-in, review, support and privacy matters. You may request a one-time publication notice. An editor may also verify a public business address on an official project source and invite its recipient to confirm. We send the publication notice only after the recipient confirms. The email includes a way to decline or withdraw before delivery. We do not send marketing newsletters or use these addresses to prove ownership.</p>

    <h2 id="cookies">Cookies and browser storage</h2>
    <p>Essential cookies support sign-in and security. Browser storage also remembers preferences such as the theme and hidden projects. This tab may keep public draft fields until you clear the draft, finish submitting or clear the tab’s storage. Use <strong>Clear draft</strong> on the submission page when using a shared device.</p>
    <p>Optional analytics and advertising are currently off by default in every region. Closing the prompt leaves them off. Use <strong>Privacy choices</strong> in the footer to accept, reject or change either choice independently. We save the latest choice, time, policy version and enabled services in this browser. If storage is blocked, your choices may last only for this visit. We ask again when the policy version or set of tracking services changes.</p>
    <ul>
      <li><strong>Analytics.</strong> With permission, we use a random 30-minute tab identifier and a server-side digest to measure impressions, page visits, clicks and navigation between projects and builders. Where enabled, Google Analytics 4 receives page and event information.</li>
      <li><strong>Advertising.</strong> With separate permission, we may use X Pixel and the X Conversions API to measure actions such as sign-ups and submissions following an ad click. A first-party attribution cookie can retain a click identifier and campaign parameters for up to seven days per click. X may receive the click identifier and conversion details.</li>
    </ul>
    <p>Turning a category off stops future tracking by our integration for that category. Providers may already have received information. You can also clear cookies and site data in your browser. This can sign you out, erase drafts and reset preferences. Your choices on other browsers or devices are separate.</p>

    <h2 id="sharing">Who receives information</h2>
    <p>Cloudflare provides hosting, request handling, database storage, queues and email delivery. Clerk provides authentication. Google and X receive measurement data when the corresponding tools are enabled and you allow them. Embedded images may load directly from other sites, which can receive your IP address and browser request information. Linked websites have their own privacy practices.</p>
    <p>We may use ChatGPT or the OpenAI API to help summarize, classify, translate or review already public material. We exclude unpublished drafts, private evidence, correspondence and account data from this use. Editors make publication and claim decisions.</p>
    <p>We may disclose information when required by law, to respond to a valid legal request or to protect people and the service. We do not sell personal data. Our providers may process data outside Hong Kong or your country. Contact us for information about destinations and any applicable transfer safeguards.</p>

    <h2 id="purposes">Reasons for processing</h2>
    <p>Where a legal basis is required, we rely on providing the service you request for account and submission functions, consent for optional tracking and personal profile publication, and legal obligations for required records and disclosures. We also have legitimate interests in maintaining an accurate public directory, verifying credits, resolving claims and preventing abuse, subject to your rights and interests.</p>

    <h2 id="retention">How long we keep information</h2>
    <ul>
      <li><strong>Review material.</strong> We schedule private evidence, review messages, notes and contact details for cleanup 30 days after an ordinary submission, claim, correction or removal request closes. Processing runs in batches. Open requests, related disputes and privacy reviews can delay cleanup. Older records without a reliable closing date require separate review.</li>
      <li><strong>Decisions and listings.</strong> We keep listing details, decision history, receipt identifiers, duplicate checks and permissions as needed to maintain the directory, handle repeat requests and manage access. We retain account data while the account is active.</li>
      <li><strong>Notifications.</strong> Unconfirmed invitations expire after 24 hours. Pending publication notices expire after 30 days without an update. We clear delivery addresses when the notice closes and may keep an address digest for 30 days to prevent repeated invitations after a decline.</li>
      <li><strong>Measurement.</strong> We use a 30-day window for site activity records and remove expired entries during subsequent activity or reporting. We use short-lived event identifiers for up to 24 hours to avoid counting conversions twice. Physical cleanup can occur later.</li>
    </ul>
    <p>We keep security records, support correspondence, backup copies and records needed for disputes or legal duties as long as necessary for those purposes. Service providers may have separate retention schedules.</p>

    <h2 id="deletion">Account deletion and public credits</h2>
    <p>Once we receive a verified account deletion, we block access, revoke management rights, clear account details and private contact information, and hide the personal profile you authorized. A limited identifier remains to prevent delayed sign-in or account events from restoring access. You lose access to account receipts. Pending removal requests can continue without the account.</p>
    <p>Deleting an account leaves projects and independently sourced credits in place. Releasing a management claim also leaves the listing in place. To remove a credit, profile or project, tell us which items you want removed. Separate anonymous email requests remain independent. Use the decline link in the confirmation email to stop a pending notice.</p>

    <h2 id="requests">Your rights and privacy requests</h2>
    <p>Write to the site operator in Hong Kong at <a href="mailto:privacy@building.pub">privacy@building.pub</a> to request access, correction, deletion, account closure or removal of a listing or credit. Include the relevant public link, what you want changed and a way to reach you. For account deletion, use your account email when possible. We may ask for information to verify identity or authority. Please keep passwords, receipt codes and identity documents out of your initial email.</p>
    <p>After verification, we apply a removal to the requested items. You can also select <strong>Request removal</strong> on a listing or <strong>Request credit removal</strong> on a project. To withdraw consent for a personal profile, use <NuxtLink to="/manage">My listings</NuxtLink> or contact us. To withdraw tracking consent, use <strong>Privacy choices</strong> below.</p>
    <p>Depending on where you live, you may also request a portable copy of your data, object to processing, ask us to restrict it or complain to your local data protection authority. Withdrawal applies going forward. In Hong Kong, you can contact the <a href="https://www.pcpd.org.hk/" rel="noreferrer">Office of the Privacy Commissioner for Personal Data</a>.</p>

    <h2 id="changes">Changes and questions</h2>
    <p>We will publish changes here and give additional notice or seek fresh consent where required. For general questions, email <a href="mailto:support@building.pub">support@building.pub</a>.</p>
  </UiPolicyDocument>
</template>
