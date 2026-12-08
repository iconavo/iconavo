import { Icon } from "@iconavo-ui/react";
import { DICTIONARIES, type Lang } from "../lib/i18n";
import { BagButton } from "./bag/BagButton";
import { LanguageSwitch } from "./LanguageSwitch";
import { PageLink } from "./PageLink";
import { AgentLogos, FigmaLogo, VSCodeLogo } from "./shell/Logos";
import { Soon } from "./shell/Soon";

/**
 * Подвал по макету (Figma «Iconavo — Макеты»): слева расширения, GitHub и «For AI agents», справа
 * документация, инструменты, конфиденциальность, язык и сумка. Лента выпусков и лицензии остаются: там
 * тексты лицензий наборов, без них нельзя (ADR-0017). «Terms» рядом с «Privacy» — сверх макета (PR 6б,
 * решение владельца 30 ноября 2026): на условия ссылается окно регистрации. Чего в продукте нет — «Soon».
 */
export function Footer({
  lang,
  languageSwitch = true,
}: {
  lang: Lang;
  languageSwitch?: boolean;
}) {
  const t = DICTIONARIES[lang];
  return (
    <footer className="site-footer">
      <div className="footer-group">
        <Soon lang={lang} className="footer-link" above>
          <FigmaLogo />
          <span>{t.figmaPlugin}</span>
        </Soon>
        <Soon lang={lang} className="footer-link" above>
          <VSCodeLogo />
          <span>{t.vscodeExtension}</span>
        </Soon>
        <a href="https://github.com/iconavo/iconavo" className="footer-link">
          <Icon icon="site:github" className="pill-icon" data-live="grow" />
          <span>GitHub</span>
        </a>
        <span className="topbar-divider footer-divider" aria-hidden="true" />
        <Soon lang={lang} className="footer-link" above>
          <span>{t.forAiAgents}</span>
          <AgentLogos />
        </Soon>
      </div>
      <div className="footer-group">
        <PageLink lang={lang} path="/changelog" className="footer-text">
          {t.footerNews}
        </PageLink>
        <PageLink lang={lang} path="/licenses" className="footer-text">
          {t.footerLicenses}
        </PageLink>
        <PageLink lang={lang} path="/docs" className="footer-text">
          {t.footerDocs}
        </PageLink>
        <Soon lang={lang} className="footer-text" above>
          {t.navTools}
        </Soon>
        <PageLink lang={lang} path="/privacy" className="footer-text">
          {t.privacy}
        </PageLink>
        <PageLink lang={lang} path="/terms" className="footer-text">
          {t.terms}
        </PageLink>
        <span className="topbar-divider" aria-hidden="true" />
        {languageSwitch ? (
          <LanguageSwitch variant="flag" className="top-circle" />
        ) : null}
        <BagButton lang={lang} variant="icon" />
      </div>
    </footer>
  );
}
