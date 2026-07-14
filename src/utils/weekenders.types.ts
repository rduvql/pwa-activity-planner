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

    export enum CountryCode {
        Ar = "ar",
        At = "at",
        Au = "au",
        Be = "be",
        Bg = "bg",
        Br = "br",
        CA = "ca",
        Ch = "ch",
        Cz = "cz",
        De = "de",
        Dk = "dk",
        Ee = "ee",
        Es = "es",
        Fi = "fi",
        Fr = "fr",
        GB = "gb",
        Gr = "gr",
        Hr = "hr",
        Hu = "hu",
        IL = "il",
        Ie = "ie",
        In = "in",
        It = "it",
        Kr = "kr",
        LV = "lv",
        Lu = "lu",
        MX = "mx",
        Ma = "ma",
        Me = "me",
        My = "my",
        Nl = "nl",
        No = "no",
        Nz = "nz",
        Pf = "pf",
        Pl = "pl",
        Pt = "pt",
        Ro = "ro",
        SE = "se",
        Sg = "sg",
        Si = "si",
        Sk = "sk",
        Tn = "tn",
        Tr = "tr",
        Ua = "ua",
        Us = "us",
        Za = "za",
    }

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

    export enum Dance {
        Bachata = "bachata",
        Country = "country",
        Dirtyfox = "dirtyfox",
        Discofox = "discofox",
        Hustle = "hustle",
        Kizomba = "kizomba",
        Lindyhop = "lindyhop",
        Modernjive = "modernjive",
        Salsa = "salsa",
        Shag = "shag",
        Tango = "tango",
        Wcs = "wcs",
        Zouk = "zouk",
    }

    export interface Facebook {
        going?: number;
        responded?: number;
    }

    export interface Link {
        kind: Kind;
        url: string;
        title?: string;
    }

    export enum Kind {
        Facebook = "facebook",
        Results = "results",
        Videos = "videos",
        Website = "website",
    }

    export enum Source {
        Dancecon = "dancecon",
        Eepro = "eepro",
        Fb = "fb",
        Imscoring = "imscoring",
        Manual = "manual",
        Scordance = "scordance",
        Stepright = "stepright",
        Wdr = "wdr",
        Westiehub = "westiehub",
        Wsdc = "wsdc",
        Ydb = "ydb",
        Youtube = "youtube",
    }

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
