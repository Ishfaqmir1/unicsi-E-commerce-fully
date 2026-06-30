"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Mail, MapPin, Shield } from "lucide-react";

function useInView(threshold = 0.15) {
  const ref = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) setIsInView(true);
        }),
      { threshold },
    );

    const currentRef = ref.current;
    if (currentRef) observer.observe(currentRef);

    return () => {
      if (currentRef) observer.unobserve(currentRef);
    };
  }, [threshold]);

  return { ref, isInView };
}

function AnimatedSection({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const { ref, isInView } = useInView(0.1);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 40 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 1.1, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function SectionHeading({ number, title }: { number: string; title: string }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <span
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
        style={{ background: "linear-gradient(135deg, #0097B2, #7ed957)" }}
      >
        {number}
      </span>
      <h2 className="text-xl font-bold text-gray-900 md:text-2xl">{title}</h2>
    </div>
  );
}

function PolicyCard({
  number,
  title,
  children,
  className = "",
}: {
  number: string;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <AnimatedSection delay={0.05} className={className}>
      <div className="h-full rounded-2xl border border-gray-100 bg-gray-50 p-6 md:p-8">
        <SectionHeading number={number} title={title} />
        {children}
      </div>
    </AnimatedSection>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 space-y-2">
      {items.map((item) => (
        <li
          key={item}
          className="flex items-start gap-3 text-sm text-gray-600 md:text-base"
        >
          <ChevronRight
            className="mt-0.5 flex-shrink-0"
            size={16}
            style={{ color: "#0097B2" }}
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function SubSection({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6 first:mt-0">
      <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 md:text-lg">
        <span
          className="rounded px-2 py-0.5 text-xs font-bold text-white"
          style={{ background: label === "B" ? "#7ed957" : "#0097B2" }}
        >
          {label}
        </span>
        {title}
      </h3>
      {children}
    </div>
  );
}

function EmailLink({ children = "support@unicsi.com" }: { children?: string }) {
  return (
    <a
      href={`mailto:${children}`}
      className="mt-2 inline-flex items-center gap-2 text-sm font-medium transition-opacity hover:opacity-75"
      style={{ color: "#0097B2" }}
    >
      <Mail size={15} />
      {children}
    </a>
  );
}

const PrivacyPolicy = () => {
  const hero = useInView(0.3);

  return (
    <div className="w-full bg-white">
      <section
        ref={hero.ref}
        className="relative flex min-h-[42vh] items-center justify-center overflow-hidden px-6 text-center md:px-12"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-10"
          style={{
            background:
              "radial-gradient(ellipse at 30% 50%, #7ed957 0%, transparent 60%), radial-gradient(ellipse at 70% 50%, #0097B2 0%, transparent 60%)",
          }}
        />

        <div className="relative max-w-7xl">
          <motion.div
            initial={{ opacity: 0, scale: 0.85 }}
            animate={hero.isInView ? { opacity: 1, scale: 1 } : {}}
            transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
            className="mb-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium text-white"
            style={{ background: "linear-gradient(135deg, #0097B2, #7ed957)" }}
          >
            <Shield size={14} />
            Legal Document
          </motion.div>

          <motion.h1
            className="text-4xl font-extrabold leading-tight text-gray-900 md:text-6xl"
            initial={{ opacity: 0, y: 50 }}
            animate={hero.isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 1.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          >
            Privacy{" "}
            <span
              style={{
                background: "linear-gradient(135deg, #0097B2, #7ed957)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              Policy
            </span>
          </motion.h1>

          <motion.p
            className="mt-4 text-sm text-gray-500 md:text-base"
            initial={{ opacity: 0, y: 20 }}
            animate={hero.isInView ? { opacity: 1, y: 0 } : {}}
            transition={{
              duration: 1.3,
              delay: 0.35,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            Last Updated:{" "}
            <span className="font-semibold text-gray-700">
              24th February, 2026
            </span>
          </motion.p>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-12 px-6 pb-24 md:px-12">
        <PolicyCard number="1" title="Introduction">
          <p className="text-sm leading-relaxed text-gray-600 md:text-base">
            <strong>Unicsi Private Limited</strong>, a company incorporated
            under the Companies Act, 2013, having its registered office at:
          </p>
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <MapPin
              size={18}
              className="mt-0.5 flex-shrink-0"
              style={{ color: "#0097B2" }}
            />
            <p className="text-sm leading-relaxed text-gray-700 md:text-base">
              Ward No. 2 Lohadanda, Dandadih Jainagar,
              <br />
              Jainagar (Koderma), Koderma,
              <br />
              Jharkhand, India - 825109
            </p>
          </div>
          <p className="mt-5 text-sm leading-relaxed text-gray-600 md:text-base">
            (hereinafter referred to as "Unicsi", "Company", "We", "Us", or
            "Our") operates the Unicsi platform, website, applications,
            integrations, and related services (collectively referred to as the
            "Platform").
          </p>
          <p className="mt-4 text-sm leading-relaxed text-gray-600 md:text-base">
            We are committed to protecting the privacy and security of users who
            access or use our Platform. This Privacy Policy explains how we
            collect, use, store, process, and share information.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-gray-600 md:text-base">
            By accessing or using the Platform, you agree to the terms of this
            Privacy Policy.
          </p>
        </PolicyCard>

        <PolicyCard number="2" title="Information We Collect">
          <SubSection label="A" title="Information Provided by Users">
            <p className="mt-2 text-sm text-gray-600 md:text-base">
              When you register, access, or use the Platform, we may collect:
            </p>
            <BulletList
              items={[
                "Full name",
                "Business name",
                "Email address",
                "Mobile number",
                "Business address",
                "GST details (if applicable)",
                "Bank account or payout details",
                "Supplier information",
                "Product and inventory information",
                "Customer details uploaded for order fulfillment and logistics operations",
                "Communications with customer support",
              ]}
            />
            <p className="mt-4 text-sm italic text-gray-500">
              If you upload customer information for order fulfillment,
              shipping, or logistics purposes, you confirm that you have
              obtained all necessary rights, permissions, and lawful consent
              required under applicable laws.
            </p>
          </SubSection>

          <SubSection label="B" title="Merchant and Store Data">
            <p className="mt-2 text-sm text-gray-600 md:text-base">
              To provide app functionality, Unicsi may access and process
              merchant store-related data including:
            </p>
            <BulletList
              items={[
                "Product information",
                "Inventory details",
                "Orders",
                "Fulfillment status",
                "Customer shipping information",
                "Tracking and logistics information",
              ]}
            />
            <p className="mt-4 text-sm leading-relaxed text-gray-600 md:text-base">
              This data is accessed solely for providing Platform functionality
              such as product import, order synchronization, fulfillment
              processing, logistics coordination, analytics, and related
              services.
            </p>
          </SubSection>

          <SubSection label="C" title="Automatically Collected Information">
            <p className="mt-2 text-sm text-gray-600 md:text-base">
              When you access the Platform, we may automatically collect:
            </p>
            <BulletList
              items={[
                "IP address",
                "Browser type",
                "Device information",
                "Operating system",
                "Usage activity",
                "Session duration",
                "Log files",
                "Referral URLs",
                "Cookies and tracking data",
              ]}
            />
            <p className="mt-4 text-sm leading-relaxed text-gray-600 md:text-base">
              This information helps us improve platform performance, security,
              and user experience.
            </p>
          </SubSection>
        </PolicyCard>

        <PolicyCard number="3" title="How We Use Information">
          <p className="mb-3 text-sm text-gray-600 md:text-base">
            We may use collected information for purposes including:
          </p>
          <BulletList
            items={[
              "Account registration and verification",
              "Product sourcing and catalog management",
              "Order synchronization and fulfillment",
              "Logistics and shipment coordination",
              "Payment processing and refunds",
              "Customer support",
              "Fraud prevention and risk monitoring",
              "Platform analytics and performance monitoring",
              "Marketing communications through email, SMS, WhatsApp, or notifications",
              "Improving Platform functionality and user experience",
              "Compliance with legal and regulatory obligations",
            ]}
          />
          <p className="mt-5 text-sm text-gray-500">
            Users may opt out of marketing communications at any time.
          </p>
        </PolicyCard>

        <PolicyCard number="4" title="Sharing of Information">
          <p className="mb-3 text-sm text-gray-600 md:text-base">
            We may share information with trusted third parties including:
          </p>
          <BulletList
            items={[
              "Logistics and shipping partners",
              "Payment gateway providers",
              "Cloud hosting and infrastructure providers",
              "Analytics providers",
              "Marketing and communication service providers",
              "Technology integration partners",
              "Government authorities or regulators where legally required",
            ]}
          />
          <p className="mt-5 text-sm font-medium text-gray-700 md:text-base">
            We do not sell personal information to third parties.
          </p>
        </PolicyCard>

        <div className="grid gap-6 md:grid-cols-2">
          <PolicyCard number="5" title="Third-Party Services" className="h-full">
            <p className="text-sm leading-relaxed text-gray-600 md:text-base">
              The Platform may integrate with third-party platforms, payment
              gateways, logistics providers, communication providers, and
              related services.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-600 md:text-base">
              Your use of such third-party services may also be governed by
              their respective privacy policies and terms.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-600 md:text-base">
              We are not responsible for the privacy practices of third-party
              services.
            </p>
          </PolicyCard>

          <PolicyCard number="6" title="Payment Processing" className="h-full">
            <p className="text-sm leading-relaxed text-gray-600 md:text-base">
              Payments on the Platform are processed through secure third-party
              payment gateways.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-600 md:text-base">
              Unicsi does not store debit card, credit card, or banking
              credential information on its servers.
            </p>
          </PolicyCard>
        </div>

        <PolicyCard number="7" title="Cookies and Tracking Technologies">
          <p className="mb-3 text-sm text-gray-600 md:text-base">
            We use cookies and similar technologies to:
          </p>
          <BulletList
            items={[
              "Improve Platform functionality",
              "Analyze traffic and user behavior",
              "Remember user preferences",
              "Enhance security and performance",
            ]}
          />
          <p className="mt-5 text-sm leading-relaxed text-gray-600 md:text-base">
            You may disable cookies through browser settings; however, some
            Platform features may not function properly.
          </p>
        </PolicyCard>

        <PolicyCard number="8" title="Data Retention">
          <p className="mb-3 text-sm text-gray-600 md:text-base">
            We retain information:
          </p>
          <BulletList
            items={[
              "As long as necessary to provide services",
              "While user accounts remain active",
              "For compliance with legal obligations",
              "For fraud prevention and dispute resolution",
              "As required by tax or regulatory authorities",
            ]}
          />
          <p className="mt-5 text-sm text-gray-600 md:text-base">
            Users may request deletion of their information by contacting:
          </p>
          <EmailLink />
          <p className="mt-4 text-sm leading-relaxed text-gray-600 md:text-base">
            Verified deletion requests will be processed within a reasonable
            period in accordance with applicable laws.
          </p>
        </PolicyCard>

        <div className="grid gap-6 md:grid-cols-2">
          <PolicyCard number="9" title="Data Security" className="h-full">
            <p className="text-sm leading-relaxed text-gray-600 md:text-base">
              We implement industry-standard technical and organizational
              security measures to protect information against unauthorized
              access, misuse, disclosure, alteration, or destruction.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-500">
              However, no digital platform or internet transmission can be
              guaranteed to be completely secure, and users acknowledge
              associated risks.
            </p>
          </PolicyCard>

          <PolicyCard
            number="10"
            title="International Data Processing"
            className="h-full"
          >
            <p className="text-sm leading-relaxed text-gray-600 md:text-base">
              Your information may be processed, transferred, or stored on
              servers located outside your state or country through trusted
              cloud infrastructure and technology service providers.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-600 md:text-base">
              By using the Platform, you consent to such processing and
              transfers where permitted by law.
            </p>
          </PolicyCard>
        </div>

        <PolicyCard number="11" title="User Rights">
          <p className="mb-3 text-sm text-gray-600 md:text-base">
            Subject to applicable laws, users may:
          </p>
          <BulletList
            items={[
              "Request access to their information",
              "Request correction of inaccurate information",
              "Request deletion of information",
              "Withdraw consent where applicable",
              "Opt out of marketing communications",
            ]}
          />
          <p className="mt-5 text-sm text-gray-600 md:text-base">
            Requests may be submitted at:
          </p>
          <EmailLink />
        </PolicyCard>

        <div className="grid gap-6 md:grid-cols-2">
          <PolicyCard number="12" title="Children's Privacy" className="h-full">
            <p className="text-sm leading-relaxed text-gray-600 md:text-base">
              The Platform is not intended for individuals under 18 years of
              age.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-600 md:text-base">
              We do not knowingly collect personal information from minors.
            </p>
          </PolicyCard>

          <PolicyCard
            number="13"
            title="Changes to This Privacy Policy"
            className="h-full"
          >
            <p className="text-sm leading-relaxed text-gray-600 md:text-base">
              We may update this Privacy Policy from time to time.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-600 md:text-base">
              Updated versions will be posted on the Platform with the revised
              effective date.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-gray-600 md:text-base">
              Continued use of the Platform after updates constitutes acceptance
              of the revised Privacy Policy.
            </p>
          </PolicyCard>
        </div>

        <AnimatedSection delay={0.05}>
          <div
            className="relative overflow-hidden rounded-2xl p-6 text-white md:p-8"
            style={{
              background: "linear-gradient(135deg, #0097B2 0%, #7ed957 100%)",
            }}
          >
            <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white opacity-10" />
            <div className="pointer-events-none absolute -bottom-8 -left-8 h-32 w-32 rounded-full bg-white opacity-10" />

            <div className="relative">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white bg-opacity-20 text-sm font-bold text-[#0097b2]">
                  14
                </span>
                <h2 className="text-xl font-bold md:text-2xl">
                  Contact Information
                </h2>
              </div>

              <p className="mb-4 text-sm font-semibold text-white/90 md:text-base">
                Unicsi Private Limited
              </p>

              <div className="mb-4 flex items-start gap-3">
                <MapPin
                  size={18}
                  className="mt-0.5 flex-shrink-0 text-white/80"
                />
                <p className="text-sm leading-relaxed text-white/85 md:text-base">
                  Ward No. 2 Lohadanda, Dandadih Jainagar
                  <br />
                  Jainagar (Koderma), Jharkhand - 825109
                  <br />
                  India
                </p>
              </div>

              <a
                href="mailto:support@unicsi.com"
                className="inline-flex items-center gap-2 text-sm font-medium text-white transition-colors hover:text-white/75 md:text-base"
              >
                <Mail size={16} />
                support@unicsi.com
              </a>
            </div>
          </div>
        </AnimatedSection>

        <PolicyCard number="15" title="Grievance Officer">
          <p className="text-sm leading-relaxed text-gray-600 md:text-base">
            In accordance with applicable Indian laws, the Grievance Officer
            details are provided below:
          </p>
          <p className="mt-5 text-sm font-semibold text-gray-800 md:text-base">
            Grievance Officer
            <br />
            Unicsi Private Limited
          </p>
          <EmailLink />
        </PolicyCard>
      </div>
    </div>
  );
};

export default PrivacyPolicy;
