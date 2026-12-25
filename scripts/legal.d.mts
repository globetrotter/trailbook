export interface Operator { name: string; address: string[]; email: string; phone?: string }
export interface Fonts { title: string; text: string }
export const FOOTER: string;
export function readOperator(text: string): Operator;
export function imprintPage(o: Operator, fonts: Fonts): string;
export function privacyPage(o: Operator, fonts: Fonts): string;
