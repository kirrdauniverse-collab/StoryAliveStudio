declare module 'nspell' {
    interface HunspellDictionary { aff: string; dic: string; }
    interface HunspellInstance {
        correct(word: string): boolean;
        suggest(word: string): string[];
    }
    const nspell: (dictionary: HunspellDictionary) => HunspellInstance;
    export default nspell;
}
