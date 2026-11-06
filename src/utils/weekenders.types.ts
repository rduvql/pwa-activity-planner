export namespace Weekenders {

    export interface JsonResponse {
        events: Event[];
        countries: Country[];
        people: string[];
    }

    export interface Country {
        code: CountryCode;
        count: number;
    }

    export type CountryCode =
        "ar" |
        "at" |
        "au" |
        "be" |
        "bg" |
        "br" |
        "ca" |
        "ch" |
        "cz" |
        "de" |
        "dk" |
        "ee" |
        "es" |
        "fi" |
        "fr" |
        "gb" |
        "gr" |
        "hr" |
        "hu" |
        "il" |
        "ie" |
        "in" |
        "it" |
        "kr" |
        "lv" |
        "lu" |
        "mx" |
        "ma" |
        "me" |
        "my" |
        "nl" |
        "no" |
        "nz" |
        "pf" |
        "pl" |
        "pt" |
        "ro" |
        "se" |
        "sg" |
        "si" |
        "sk" |
        "tn" |
        "tr" |
        "ua" |
        "us" |
        "za";

    export interface Event {
        name: string;
        sunday: Date;
        sources: Source[];
        country_code: CountryCode;
        wsdc?: boolean;
        links?: Link[];
        venues?: { [key: string]: Venue; };
        dances: Dance[];
        series?: string;
        hotel?: boolean;
        nasde?: boolean;
        cancelled?: boolean;
        facebook?: { [key: string]: Facebook; };
        cover?: string;
        people?: string[];
        ydb?: Ydb[];
    }

    export type Dance =
        "bachata" |
        "country" |
        "dirtyfox" |
        "discofox" |
        "hustle" |
        "kizomba" |
        "lindyhop" |
        "modernjive" |
        "salsa" |
        "shag" |
        "tango" |
        "wcs" |
        "zouk";

    export interface Facebook {
        going?: number;
        responded?: number;
    }

    export interface Link {
        kind: Kind;
        url: string;
        title?: string;
    }

    export type Kind =
        "facebook" |
        "results" |
        "videos" |
        "website";

    export type Source =
        "dancecon" |
        "eepro" |
        "fb" |
        "imscoring" |
        "manual" |
        "scordance" |
        "stepright" |
        "wdr" |
        "westiehub" |
        "wsdc" |
        "ydb" |
        "youtube";

    export interface Venue {
        address?: string;
        name?: string;
        url?: string;
    }

    export interface Ydb {
        url: string;
        experiences?: number;
        going?: number;
    }

}
