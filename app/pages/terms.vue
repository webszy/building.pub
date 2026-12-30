<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.terms)
</script>

<template>
  <UiPolicyDocument page="/terms">
    <p>building.pub is a public directory of projects and the people and teams behind them. An independent developer based in Hong Kong operates the service. These terms cover the website, our public API and our Model Context Protocol (MCP) tools.</p>
    <p>When you register, submit a recommendation or claim a listing, we ask you to agree to these terms and read our <NuxtLink to="/privacy">Privacy Policy</NuxtLink>. If you act for an organization, you must have authority to do so.</p>
    <nav aria-label="In these terms" class="border-catalog-border my-6 flex flex-wrap gap-x-5 gap-y-2 border-y py-4 text-sm">
      <a href="#submissions">Submissions</a>
      <a href="#rights">Content rights</a>
      <a href="#claims">Claims</a>
      <a href="#reuse">Reuse and API</a>
      <a href="#removal">Removal</a>
    </nav>

    <h2 id="participation">Who can participate</h2>
    <p>You must be at least 18 years old to register, submit a project or builder, or claim a listing. This includes anonymous recommendations and submissions made through an agent. You can browse, report a problem and <NuxtLink to="/privacy#requests">make a privacy request</NuxtLink> without an account or an age declaration.</p>
    <p>Browsing, submitting and claiming listings are free at launch. We do not charge for review or offer paid placement at launch. If a paid feature becomes available, we will explain the price and applicable terms before you choose to buy it.</p>

    <h2 id="submissions">How submissions work</h2>
    <p>Creators can submit their own work. Other people can recommend a project, and editors can add projects they find through public sources. Each listing needs a public project link. Check for an existing listing before submitting a new one.</p>
    <ul>
      <li>Provide accurate information, identify your relationship to the work and cite public sources for credits. If you are recommending someone else, respect their privacy and use only material you have permission to share.</li>
      <li>Keep private evidence in the review fields. Omit passwords, private keys, identity documents, confidential material and unrelated personal information.</li>
      <li>Keep your account and private receipt codes secure. You can check progress in <NuxtLink to="/submissions">My submissions</NuxtLink>. We cannot recover a lost guest code.</li>
    </ul>
    <p>Editors review projects, credits, profiles and changes separately. We may ask for evidence, correct factual errors, link duplicates to an existing entry, decline a request or remove a listing. A receipt confirms that we received the request. We cannot promise publication, a review date, a ranking or continued placement.</p>

    <h2 id="rights">Your content and our permission to display it</h2>
    <p>You and the relevant rights holders keep your rights. For material you have authority to license, including descriptions, logos and screenshots, you give building.pub a non-exclusive, royalty-free license to store and display it on building.pub and to resize or convert files for that display. This permission lasts only as needed to review and display the material on the site.</p>
    <p>We need separate permission to use your submitted material in off-site promotions or distribute the original text or images through our public API or MCP tools. Public pages can appear in search results. Editors may independently research public facts and write their own summaries. We may use AI tools to help with material that is already public, as described in the <NuxtLink to="/privacy#sharing">Privacy Policy</NuxtLink>.</p>
    <p>Names, trademarks and logos belong to their respective owners. A listing does not imply a partnership, endorsement or approval by the project owner.</p>

    <h2 id="claims">Public credits, profiles and claims</h2>
    <p>We may display a verified public name and its source alongside a project. To publish a personal profile, we require an editor to verify the person’s identity and the person to give separate permission. A recommendation or public credit by itself grants no power to manage a listing.</p>
    <p>Claim only a project or profile you are authorized to manage. We may check supporting evidence and review competing claims. Approval gives you access to the applicable management tools. Ownership of the project and intellectual property stays with the rights holders. We may revoke access if your authority changes or the evidence proves inaccurate.</p>
    <p>You can release a claim or withdraw personal profile consent in <NuxtLink to="/manage">My listings</NuxtLink>. Releasing a claim ends management access. Withdrawing profile consent hides the personal profile. Deleting your account also hides the personal profile you authorized. Public projects and independently sourced credits can remain unless you request their removal.</p>

    <h2 id="reuse">Quoting the directory and using the API</h2>
    <p>You may link to public pages and quote short excerpts of building.pub’s own editorial writing with credit and a link to the source page. Ordinary search engines may index public pages in accordance with our published crawler instructions.</p>
    <p>For the directory we compile and the material we write, obtain separate permission before bulk scraping, systematic copying, commercial reuse or use for AI model training. Email <a href="mailto:support@building.pub">support@building.pub</a> with your proposed use. These terms preserve exceptions and rights available to you under applicable law. Third-party material remains subject to its owners’ rights.</p>
    <p>Use the <NuxtLink to="/mcp">documented API and MCP tools</NuxtLink> within their published limits. These tools provide basic facts and links and may include independently written summaries. Access does not grant a license to republish the catalog. Before an agent submits anything, it must show you the terms and privacy policy, obtain your age and terms declaration, and get your approval of the draft.</p>

    <h2 id="conduct">Responsible use</h2>
    <p>Do not impersonate others, submit false claims, publish private information without authority, infringe someone’s rights, send spam, distribute harmful material, evade limits, interfere with the service or access someone else’s account or private records. We may restrict access or remove content to address misuse, protect users, investigate reports or comply with applicable law.</p>

    <h2 id="removal">Corrections, rights complaints and removal</h2>
    <p>Use the relevant listing’s update or removal option, or email <a href="mailto:privacy@building.pub">privacy@building.pub</a>. Include the public URL, identify the project, profile, credit or material concerned, and tell us what you want changed. For a rights complaint, explain your relationship to the work and provide a source or other evidence of your authority.</p>
    <p>We may ask for verification and consider competing evidence. After verification, we apply removal to the requested items. You can challenge a decision by replying with the relevant reference and additional information. See <NuxtLink to="/privacy#retention">how we retain review records</NuxtLink>.</p>

    <h2 id="service">Using third-party projects</h2>
    <p>Listings can contain errors or become outdated. Check important details with the project owner before downloading software, sharing data or paying for an outside service. Third parties operate their own sites and set their own terms. We cannot guarantee the availability, safety or accuracy of external projects or uninterrupted access to this directory. Your mandatory legal rights remain in place.</p>

    <h2 id="changes">Changes and contact</h2>
    <p>We will post revised terms here with their effective date and give notice of material changes where required. For service questions or concerns about these terms, contact <a href="mailto:support@building.pub">support@building.pub</a>.</p>
  </UiPolicyDocument>
</template>
