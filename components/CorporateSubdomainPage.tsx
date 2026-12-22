import React, { useEffect } from 'react';
import {
  COMPANY_ENTITY_TYPE,
  COMPANY_FILE_NUMBER,
  COMPANY_INCORPORATION_DATE,
  COMPANY_JURISDICTION,
  COMPANY_LEGAL_NAME,
  COMPANY_REGISTERED_AGENT,
  COMPANY_REGISTERED_AGENT_ADDRESS,
  COPYRIGHT_YEAR,
  TRADEMARK_RELATIONSHIP,
} from '../constants/legal.ts';

const INCORPORATION_DATE_DISPLAY = new Date(`${COMPANY_INCORPORATION_DATE}T00:00:00Z`).toLocaleDateString('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

const FORMATION_FACTS: Array<{ label: string; value: string; mono?: boolean }> = [
  { label: 'Legal name', value: COMPANY_LEGAL_NAME },
  { label: 'Entity type', value: COMPANY_ENTITY_TYPE },
  { label: 'Jurisdiction', value: `${COMPANY_JURISDICTION} (Domestic)` },
  { label: 'File number', value: COMPANY_FILE_NUMBER, mono: true },
  { label: 'Incorporated', value: INCORPORATION_DATE_DISPLAY },
  { label: 'Registered agent', value: COMPANY_REGISTERED_AGENT },
  { label: 'Registered agent address', value: COMPANY_REGISTERED_AGENT_ADDRESS },
];

const POLICY_LINKS: Array<{ href: string; eyebrow: string; title: string; description: string }> = [
  {
    href: 'https://tos.landsurv.ai',
    eyebrow: 'Binding contract',
    title: 'Terms of Service',
    description: 'The commercial terms that govern use of the LandSurv.ai platform.',
  },
  {
    href: 'https://legal.landsurv.ai',
    eyebrow: 'Professional practice',
    title: 'Legal & Compliance',
    description: 'Licensing context, professional-use boundaries, and statutory notices.',
  },
  {
    href: 'https://privacy.landsurv.ai',
    eyebrow: 'Privacy',
    title: 'Privacy Policy',
    description: 'How personal data, local storage, telemetry, and data-subject rights are handled.',
  },
  {
    href: 'https://compliance.landsurv.ai',
    eyebrow: 'Security',
    title: 'Security & Compliance',
    description: 'Security controls, AI policy gates, and trust-center documentation.',
  },
];

const BuildingIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" />
  </svg>
);

const DocumentIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
  </svg>
);

const ArrowRightIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
  </svg>
);

export function CorporateSubdomainPage() {
  useEffect(() => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: COMPANY_LEGAL_NAME,
      legalName: COMPANY_LEGAL_NAME,
      url: 'https://corporate.landsurv.ai',
      identifier: COMPANY_FILE_NUMBER,
      foundingDate: COMPANY_INCORPORATION_DATE,
      email: 'legal@landsurv.ai',
      brand: { '@type': 'Brand', name: 'LandSurv.ai' },
      description:
        'LSAI, Inc. is a Delaware corporation and the company behind LandSurv.ai, a software platform for land-surveying and civil-engineering workflows.',
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-slate-900 to-gray-950 text-gray-200 selection:bg-cyan-500/30 selection:text-cyan-100">
      <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-gray-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <a href="https://landsurv.ai" className="text-xl font-extrabold tracking-tighter text-gray-100">
              Land<span className="text-cyan-400">Surv</span><span className="text-emerald-400">.ai</span>
            </a>
            <span className="text-gray-700" aria-hidden="true">/</span>
            <span className="text-sm font-semibold text-cyan-400">Corporate</span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="https://legal.landsurv.ai"
              className="hidden text-xs font-semibold text-slate-300 transition-colors hover:text-white sm:inline"
            >
              Legal &amp; Compliance
            </a>
            <a
              href="https://landsurv.ai"
              className="rounded-lg border border-cyan-400/50 bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-all hover:border-cyan-300 hover:bg-slate-800 sm:text-sm"
            >
              Launch App &rarr;
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 lg:px-8">
        <section className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950/80 px-6 py-10 shadow-2xl sm:px-10">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-cyan-400">
            Corporate information &nbsp;&middot;&nbsp; {COMPANY_JURISDICTION}
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">{COMPANY_LEGAL_NAME}</h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-gray-300">
            LandSurv.ai&trade; is a product of {COMPANY_LEGAL_NAME}, a {COMPANY_JURISDICTION} corporation. This page
            publishes the company formation facts behind the platform, identifies the contracting entity that publishes
            its policies, and records the trademark attribution for the LandSurv.ai name.
          </p>
          <div className="mt-7 flex flex-wrap gap-3 text-sm">
            <a
              href="#formation"
              className="rounded-lg border border-cyan-400/60 bg-slate-900 px-4 py-2.5 font-semibold text-white transition-all hover:border-cyan-300 hover:bg-slate-800"
            >
              Formation Record
            </a>
            <a
              href="https://legal.landsurv.ai"
              className="rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-2.5 font-semibold text-gray-200 transition-colors hover:border-slate-600 hover:bg-slate-800/70"
            >
              Legal &amp; Compliance
            </a>
            <a
              href="mailto:legal@landsurv.ai"
              className="rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-2.5 font-semibold text-cyan-300 transition-colors hover:border-cyan-400/40 hover:text-cyan-200"
            >
              legal@landsurv.ai
            </a>
          </div>
        </section>

        <section id="formation" className="scroll-mt-24 pt-12">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Formation record</p>
            <h2 className="mt-2 text-2xl font-bold text-white">Registered in the State of Delaware.</h2>
            <p className="mt-3 leading-7 text-gray-400">
              {COMPANY_LEGAL_NAME} was incorporated in {COMPANY_JURISDICTION} on {INCORPORATION_DATE_DISPLAY}. The
              company operates and publishes LandSurv.ai&trade; and is the contracting party for the platform Terms of
              Service and the publisher of its legal and privacy notices.
            </p>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-5">
            <div className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-6 lg:col-span-3">
              <div className="mb-4 flex items-center gap-2.5">
                <BuildingIcon className="h-5 w-5 text-cyan-400" />
                <h3 className="font-semibold text-gray-100">Delaware Division of Corporations</h3>
              </div>
              <dl data-testid="corporate-formation-facts" className="divide-y divide-white/[0.06]">
                {FORMATION_FACTS.map(({ label, value, mono }) => (
                  <div key={label} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                    <dt className="text-sm text-gray-500">{label}</dt>
                    <dd className={`text-sm font-semibold text-gray-100 sm:text-right ${mono ? 'font-mono tracking-wide text-cyan-300' : ''}`}>
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-6 lg:col-span-2">
              <div className="mb-4 flex items-center gap-2.5">
                <DocumentIcon className="h-5 w-5 text-emerald-400" />
                <h3 className="font-semibold text-gray-100">What this record means</h3>
              </div>
              <ul className="space-y-3 text-sm leading-6 text-gray-400">
                <li>
                  <strong className="text-gray-200">One operating company.</strong> {COMPANY_LEGAL_NAME} is the legal
                  entity behind the LandSurv.ai product and brand.
                </li>
                <li>
                  <strong className="text-gray-200">One contracting party.</strong> The Terms of Service name{' '}
                  {COMPANY_LEGAL_NAME}, a {COMPANY_JURISDICTION} corporation, as the counterparty.
                </li>
                <li>
                  <strong className="text-gray-200">One registered agent.</strong> {COMPANY_REGISTERED_AGENT} maintains
                  the company registered office in {COMPANY_JURISDICTION} for service of process.
                </li>
              </ul>
              <p className="mt-5 border-t border-white/[0.06] pt-4 text-xs leading-5 text-gray-500">
                Formation facts are summarized from the public Delaware Division of Corporations record for
                convenience. This page is not a certificate of good standing.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-12 rounded-2xl border border-emerald-400/20 bg-gradient-to-r from-emerald-950/25 via-slate-950/40 to-slate-950/40 p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Trademark attribution</p>
          <h2 className="mt-2 text-xl font-bold text-white">LandSurv.ai&trade; is a product of {COMPANY_LEGAL_NAME}.</h2>
          <p className="mt-3 max-w-4xl text-sm leading-7 text-gray-300">
            LandSurv.ai, the LandSurv.ai wordmark, and the LandSurv.ai logo are trademarks {TRADEMARK_RELATIONSHIP} {COMPANY_LEGAL_NAME}
            in the United States and other jurisdictions. All other product names, company names, and marks are the
            property of their respective owners. Use of a third-party name does not imply affiliation, endorsement, or
            sponsorship.
          </p>
        </section>

        <section className="pt-12">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">Governing documents</p>
          <h2 className="mt-2 text-2xl font-bold text-white">The policies published by {COMPANY_LEGAL_NAME}.</h2>
          <p className="mt-2 max-w-3xl text-gray-400">
            These live documents define the binding terms, privacy commitments, and security posture of the platform.
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {POLICY_LINKS.map(({ href, eyebrow, title, description }) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-xl border border-white/[0.08] bg-slate-900/60 p-5 transition-all hover:-translate-y-0.5 hover:border-cyan-400/40 hover:bg-slate-900 hover:shadow-lg hover:shadow-cyan-950/25"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-400">
                      {eyebrow}
                    </span>
                    <h3 className="mt-1.5 font-bold text-gray-100 transition-colors group-hover:text-cyan-300">{title}</h3>
                    <p className="mt-1.5 text-sm leading-6 text-gray-400">{description}</p>
                  </div>
                  <ArrowRightIcon className="mt-1 h-4 w-4 text-cyan-400 transition-transform group-hover:translate-x-1" />
                </div>
              </a>
            ))}
          </div>
        </section>

        <section className="pt-12">
          <div className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
            <h2 className="text-xl font-bold text-white">Corporate &amp; legal contacts</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Contracts &amp; trademarks</div>
                <a href="mailto:legal@landsurv.ai" className="mt-1 block text-sm font-semibold text-cyan-300 hover:text-cyan-200">
                  legal@landsurv.ai
                </a>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Customer support</div>
                <a href="mailto:support@landsurv.ai" className="mt-1 block text-sm font-semibold text-cyan-300 hover:text-cyan-200">
                  support@landsurv.ai
                </a>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Security reports</div>
                <a href="mailto:security@landsurv.ai" className="mt-1 block text-sm font-semibold text-cyan-300 hover:text-cyan-200">
                  security@landsurv.ai
                </a>
              </div>
            </div>
          </div>
        </section>

        <footer
          data-testid="corporate-footer"
          className="mt-12 border-t border-gray-800 pt-8 text-sm leading-6 text-gray-500"
        >
          <p>
            &copy; {COPYRIGHT_YEAR} LandSurv.ai&trade; &middot; A product of {COMPANY_LEGAL_NAME} &middot;{' '}
            {COMPANY_JURISDICTION}
          </p>
          <p className="mt-2">
            This page is informational and does not constitute legal advice or a statement of good standing. The{' '}
            <a href="https://tos.landsurv.ai" className="text-cyan-400 hover:underline">
              Terms of Service
            </a>{' '}
            control in the event of any conflict between this summary and a binding agreement.
          </p>
        </footer>
      </main>
    </div>
  );
}
