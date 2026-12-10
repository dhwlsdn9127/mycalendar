import { useState, type ReactNode } from "react";
import { Button } from "../../components/Button";
import { Modal } from "../../components/Modal";
import { t, useLang } from "../../i18n";

interface Props {
  children: ReactNode | ((close: () => void) => ReactNode);
}

/** 태블릿 슬라이드 패널·모바일 하단 시트로 여는 필터(4.1). 데스크톱은 호출 측이 인라인으로 둔다. */
export function FilterSheet({ children }: Props) {
  useLang();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t("필터")}
      </Button>
      {open && (
        <Modal title={t("필터")} variant="panel" onClose={close}>
          {typeof children === "function" ? children(close) : children}
        </Modal>
      )}
    </>
  );
}
