export interface Licenses {
  sections: { title: string; text: string[] }[];
}
export const OUT: string;
export function paragraphs(text: string): string[];
export function build(): Licenses;
export function textOf(licenses: Licenses): string;
