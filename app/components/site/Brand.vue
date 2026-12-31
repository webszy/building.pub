<script setup lang="ts">
import { siteBrand } from '~~/shared/site'
</script>

<template>
  <NuxtLink class="bp-brand-motion block w-fit max-w-full overflow-visible" to="/" :aria-label="siteBrand.name">
    <!-- Outlined artwork from Building-Brand-Kit/web/inline-logo.svg. -->
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -1.5 1584 375" width="144" height="34" class="max-w-full" aria-hidden="true" focusable="false">
      <g class="building-mark" transform="translate(0 1) scale(1.115)">
        <path fill="var(--building-a, #F6A3C1)" fill-rule="evenodd" d="M29 0H62C79 0 91 12 91 30V107C103 104 116 103 130 103C198 103 250 153 250 216C250 281 198 331 130 331H65C24 331 0 307 0 267V29C0 12 12 0 29 0ZM105 167C86 167 73 180 73 199V230C73 249 86 262 105 262H141C160 262 173 249 173 230V199C173 180 160 167 141 167Z" />
        <rect class="building-block" x="112" y="0" width="92" height="86" rx="23" fill="var(--building-b, #91CFF0)" />
      </g>
      <g transform="translate(-105 0)">
        <g fill="var(--building-ink, #374656)" fill-rule="evenodd">
          <path transform="translate(476)" d="M0 59Q0 43 16 43H39Q55 43 55 59V136C68 127 84 122 102 122C150 122 185 157 185 209C185 260 150 297 102 297C78 297 61 288 51 276V278Q51 294 35 294H16Q0 294 0 278ZM53 208C53 232 70 250 93 250C116 250 132 232 132 208C132 184 116 166 93 166C70 166 53 184 53 208Z" />
          <path d="M679 138Q679 122 695 122H718Q734 122 734 138V214C734 236 744 248 762 248C780 248 790 236 790 214V138Q790 122 806 122H829Q845 122 845 138V214C845 267 814 297 762 297C710 297 679 267 679 214Z" />
          <circle cx="893" cy="73" r="31" />
          <rect x="865.5" y="122" width="55" height="172" rx="16" />
          <rect x="946" y="43" width="55" height="251" rx="16" />
          <path transform="translate(1206) scale(-1 1)" d="M0 59Q0 43 16 43H39Q55 43 55 59V136C68 127 84 122 102 122C150 122 185 157 185 209C185 260 150 297 102 297C78 297 61 288 51 276V278Q51 294 35 294H16Q0 294 0 278ZM53 208C53 232 70 250 93 250C116 250 132 232 132 208C132 184 116 166 93 166C70 166 53 184 53 208Z" />
          <circle cx="1259" cy="73" r="31" />
          <rect x="1231.5" y="122" width="55" height="172" rx="16" />
          <path d="M1312 138Q1312 122 1328 122H1347Q1363 122 1363 140C1377 127 1393 121 1414 121C1458 121 1483 151 1483 201V278Q1483 294 1467 294H1444Q1428 294 1428 278V205C1428 181 1417 168 1398 168C1379 168 1367 182 1367 206V278Q1367 294 1351 294H1328Q1312 294 1312 278Z" />
          <path d="M1636 140Q1636 123 1652 123H1669Q1685 123 1685 139V281C1685 340 1648 372 1587 372C1557 372 1534 364 1516 348Q1504 338 1515 325L1527 313Q1536 303 1549 311C1561 320 1575 326 1590 326C1617 326 1632 311 1632 284V273C1620 284 1603 290 1583 290C1535 290 1500 253 1500 206C1500 158 1535 121 1583 121C1605 121 1623 128 1636 140ZM1553 205C1553 228 1570 245 1592 245C1615 245 1632 228 1632 205C1632 182 1615 165 1592 165C1570 165 1553 182 1553 205Z" />
        </g>
      </g>
    </svg>
  </NuxtLink>
</template>
