"use client";
// The layout is a server component and cannot pass a render function, so the toast is bound to <Result> here.
import { Result } from "./ActionForms";
import { FlashToast as Toast } from "./Flash";

export function FlashToast() {
  return <Toast render={(state, linkLabel) => <Result state={state} linkLabel={linkLabel} />} />;
}
