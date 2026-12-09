import { Icon } from "@iconavo-ui/react";
import { homeSubtitleText } from "../../lib/catalog-view";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { FigmaLogo, VSCodeLogo } from "../shell/Logos";
import { Soon } from "../shell/Soon";

/**
 * Начало главной по макету: заголовок, подзаголовок с настоящими числами каталога (без «460,000+» и «drawn
 * in-house» из макета: иконки не наши) и ссылки на расширения и GitHub. Расширений пока нет — «Soon».
 * Подзаголовок называет Iconavo и объясняет, что это (проверка бренда Google, 30 ноября 2026).
 */
export async function HomeIntro({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const subtitle = await homeSubtitleText(lang);
  return (
    <div className="hero-intro">
      <div className="hero-text">
        <h1 className="hero-title">{t.homeTitle}</h1>
        <p className="hero-subtitle">{subtitle}</p>
      </div>
      <div className="hero-links">
        <Soon lang={lang} className="hero-link">
          <FigmaLogo />
          <span>{t.figmaPlugin}</span>
        </Soon>
        <Soon lang={lang} className="hero-link">
          <VSCodeLogo />
          <span>{t.vscodeExtension}</span>
        </Soon>
        <a href="https://github.com/iconavo/iconavo" className="hero-link">
          <Icon icon="site:github" className="pill-icon" data-live="grow" />
          <span>GitHub</span>
        </a>
      </div>
    </div>
  );
}
