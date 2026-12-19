import { useTranslation } from "react-i18next";
import { Typography } from "#/ui/typography";
import { I18nKey } from "#/i18n/declaration";

export function HomeHeaderTitle() {
  const { t } = useTranslation("openhands");

  return (
    <div
      data-testid="home-header-title"
      className="flex w-full flex-col items-center gap-4 py-2"
    >
      <span className="home-eyebrow">
        <span className="size-1.5 rounded-full bg-accent" aria-hidden />
        {t(I18nKey.BRANDING$OPENHANDS)}
      </span>
      <Typography.H1 className="home-title w-full text-center text-balance">
        {t(I18nKey.HOME$WHAT_TO_WORK_ON)}
      </Typography.H1>
      <p
        data-testid="home-header-subtitle"
        className="home-subtitle text-center text-text-tertiary"
      >
        {t(I18nKey.HOME$ENGINEERING_TASKS_SUBHEADER)}
      </p>
    </div>
  );
}
