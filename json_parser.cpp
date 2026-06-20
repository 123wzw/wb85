#include <string>
#include <vector>
#include <map>
#include <variant>
#include <cctype>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <cstdint>
#include <emscripten.h>
#include <emscripten/bind.h>

using namespace emscripten;

namespace json {

struct JsonValue;
using JsonObject = std::map<std::string, JsonValue>;
using JsonArray = std::vector<JsonValue>;

struct JsonValue {
    enum class Type { Null, Bool, Number, String, Array, Object };
    
    Type type;
    std::variant<
        std::monostate,
        bool,
        double,
        std::string,
        std::vector<JsonValue>,
        std::map<std::string, JsonValue>
    > value;

    JsonValue() : type(Type::Null), value(std::monostate{}) {}
    JsonValue(bool b) : type(Type::Bool), value(b) {}
    JsonValue(double n) : type(Type::Number), value(n) {}
    JsonValue(const std::string& s) : type(Type::String), value(s) {}
    JsonValue(const char* s) : type(Type::String), value(std::string(s)) {}
    JsonValue(const JsonArray& a) : type(Type::Array), value(a) {}
    JsonValue(const JsonObject& o) : type(Type::Object), value(o) {}
};

struct TimingResult {
    double total_time;
    double tokenize_time;
    double parse_time;
    double build_time;
    bool success;
    std::string error_message;
    int parsed_string_length;
    int tokens_memory_bytes;
    int ast_memory_bytes;
    int total_memory_bytes;
};

static bool hexDigitValue(char c, int& val) {
    if (c >= '0' && c <= '9') {
        val = c - '0';
        return true;
    }
    if (c >= 'a' && c <= 'f') {
        val = 10 + (c - 'a');
        return true;
    }
    if (c >= 'A' && c <= 'F') {
        val = 10 + (c - 'A');
        return true;
    }
    return false;
}

static bool parseHex4(const std::string& input, size_t pos, int& code) {
    if (pos + 3 >= input.size()) {
        return false;
    }
    int d0, d1, d2, d3;
    if (!hexDigitValue(input[pos], d0)) return false;
    if (!hexDigitValue(input[pos + 1], d1)) return false;
    if (!hexDigitValue(input[pos + 2], d2)) return false;
    if (!hexDigitValue(input[pos + 3], d3)) return false;
    code = (d0 << 12) | (d1 << 8) | (d2 << 4) | d3;
    return true;
}

static void appendUtf8(std::string& str, uint32_t code) {
    if (code < 0x80) {
        str += static_cast<char>(code);
    } else if (code < 0x800) {
        str += static_cast<char>(0xC0 | (code >> 6));
        str += static_cast<char>(0x80 | (code & 0x3F));
    } else if (code < 0x10000) {
        str += static_cast<char>(0xE0 | (code >> 12));
        str += static_cast<char>(0x80 | ((code >> 6) & 0x3F));
        str += static_cast<char>(0x80 | (code & 0x3F));
    } else {
        str += static_cast<char>(0xF0 | (code >> 18));
        str += static_cast<char>(0x80 | ((code >> 12) & 0x3F));
        str += static_cast<char>(0x80 | ((code >> 6) & 0x3F));
        str += static_cast<char>(0x80 | (code & 0x3F));
    }
}

class JsonParser {
public:
    enum class TokenType {
        Null, True, False, Number, String,
        LCurly, RCurly, LBracket, RBracket,
        Comma, Colon
    };

    struct Token {
        TokenType type;
        std::string str_value;
        double num_value;
        size_t pos;
    };

    static int estimateTokenMemory(const Token& tok) {
        int mem = 0;
        mem += static_cast<int>(tok.str_value.capacity() + 1);
        return mem;
    }

    static int estimateValueMemory(const JsonValue& val) {
        int mem = static_cast<int>(sizeof(JsonValue));
        
        switch (val.type) {
            case JsonValue::Type::String: {
                const std::string& s = std::get<std::string>(val.value);
                mem += static_cast<int>(s.capacity() + 1);
                break;
            }
            case JsonValue::Type::Array: {
                const JsonArray& arr = std::get<JsonArray>(val.value);
                mem += static_cast<int>(arr.capacity() * sizeof(JsonValue));
                for (const auto& elem : arr) {
                    mem += estimateValueMemory(elem);
                }
                break;
            }
            case JsonValue::Type::Object: {
                const JsonObject& obj = std::get<JsonObject>(val.value);
                for (const auto& pair : obj) {
                    mem += static_cast<int>(pair.first.capacity() + 1);
                    mem += estimateValueMemory(pair.second);
                }
                mem += static_cast<int>(obj.size() * (sizeof(std::string) + sizeof(JsonValue)));
                break;
            }
            default:
                break;
        }
        
        return mem;
    }

    static TimingResult parse(const std::string& input) {
        TimingResult timing;
        timing.total_time = 0;
        timing.tokenize_time = 0;
        timing.parse_time = 0;
        timing.build_time = 0;
        timing.success = false;
        timing.error_message = "";
        timing.parsed_string_length = 0;
        timing.tokens_memory_bytes = 0;
        timing.ast_memory_bytes = 0;
        timing.total_memory_bytes = 0;

        double t0 = getTime();

        std::vector<Token> tokens;
        double t1 = getTime();
        size_t error_pos = 0;
        int strLen = 0;
        bool tokenize_ok = tokenize(input, tokens, timing.error_message, error_pos, strLen);
        double t2 = getTime();
        timing.tokenize_time = t2 - t1;
        timing.parsed_string_length = strLen;

        if (!tokenize_ok) {
            timing.total_time = getTime() - t0;
            return timing;
        }

        int tokenMem = static_cast<int>(tokens.capacity() * sizeof(Token));
        for (const auto& tok : tokens) {
            tokenMem += estimateTokenMemory(tok);
        }
        timing.tokens_memory_bytes = tokenMem;

        size_t pos = 0;
        double t3 = getTime();
        JsonValue value;
        bool parse_ok = parseValue(tokens, pos, value, timing.error_message, error_pos);
        double t4 = getTime();
        timing.parse_time = t4 - t3;

        if (!parse_ok) {
            timing.total_time = getTime() - t0;
            return timing;
        }

        double t5 = getTime();
        timing.success = true;
        timing.ast_memory_bytes = estimateValueMemory(value);
        timing.total_memory_bytes = timing.tokens_memory_bytes + timing.ast_memory_bytes;
        double t6 = getTime();
        timing.build_time = t6 - t5;

        timing.total_time = getTime() - t0;
        return timing;
    }

private:
    static double getTime() {
        return emscripten_get_now() / 1000.0;
    }

    static bool tokenize(const std::string& input, std::vector<Token>& tokens, std::string& error, size_t& error_pos, int& totalStrLen) {
        size_t i = 0;
        size_t len = input.size();
        totalStrLen = 0;

        while (i < len) {
            char c = input[i];

            if (std::isspace(static_cast<unsigned char>(c))) {
                i++;
                continue;
            }

            size_t token_start = i;

            switch (c) {
                case '{':
                    tokens.push_back({TokenType::LCurly, "", 0, token_start});
                    i++;
                    break;
                case '}':
                    tokens.push_back({TokenType::RCurly, "", 0, token_start});
                    i++;
                    break;
                case '[':
                    tokens.push_back({TokenType::LBracket, "", 0, token_start});
                    i++;
                    break;
                case ']':
                    tokens.push_back({TokenType::RBracket, "", 0, token_start});
                    i++;
                    break;
                case ',':
                    tokens.push_back({TokenType::Comma, "", 0, token_start});
                    i++;
                    break;
                case ':':
                    tokens.push_back({TokenType::Colon, "", 0, token_start});
                    i++;
                    break;
                case '"': {
                    std::string str;
                    size_t str_start = i;
                    i++;
                    
                    while (i < len && input[i] != '"') {
                        if (input[i] == '\\') {
                            if (i + 1 >= len) {
                                error = "Unterminated escape sequence";
                                error_pos = i;
                                return false;
                            }
                            char esc = input[i + 1];
                            switch (esc) {
                                case '"': str += '"'; i += 2; break;
                                case '\\': str += '\\'; i += 2; break;
                                case '/': str += '/'; i += 2; break;
                                case 'b': str += '\b'; i += 2; break;
                                case 'f': str += '\f'; i += 2; break;
                                case 'n': str += '\n'; i += 2; break;
                                case 'r': str += '\r'; i += 2; break;
                                case 't': str += '\t'; i += 2; break;
                                case 'u': {
                                    if (i + 5 >= len) {
                                        error = "Incomplete unicode escape";
                                        error_pos = i;
                                        return false;
                                    }
                                    int code;
                                    if (!parseHex4(input, i + 2, code)) {
                                        error = "Invalid unicode escape";
                                        error_pos = i;
                                        return false;
                                    }
                                    
                                    if (code >= 0xD800 && code <= 0xDBFF) {
                                        if (i + 11 >= len) {
                                            error = "Incomplete surrogate pair";
                                            error_pos = i;
                                            return false;
                                        }
                                        if (input[i + 6] != '\\' || input[i + 7] != 'u') {
                                            error = "Expected second half of surrogate pair";
                                            error_pos = i + 6;
                                            return false;
                                        }
                                        int low;
                                        if (!parseHex4(input, i + 8, low)) {
                                            error = "Invalid low surrogate";
                                            error_pos = i + 8;
                                            return false;
                                        }
                                        if (low < 0xDC00 || low > 0xDFFF) {
                                            error = "Invalid low surrogate range";
                                            error_pos = i + 8;
                                            return false;
                                        }
                                        uint32_t full = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
                                        appendUtf8(str, full);
                                        i += 12;
                                    } else if (code >= 0xDC00 && code <= 0xDFFF) {
                                        error = "Unexpected low surrogate without high surrogate";
                                        error_pos = i;
                                        return false;
                                    } else {
                                        appendUtf8(str, static_cast<uint32_t>(code));
                                        i += 6;
                                    }
                                    break;
                                }
                                default:
                                    error = std::string("Invalid escape character: \\") + esc;
                                    error_pos = i;
                                    return false;
                            }
                        } else {
                            unsigned char uc = static_cast<unsigned char>(input[i]);
                            if (uc < 0x20) {
                                error = "Control character in string";
                                error_pos = i;
                                return false;
                            }
                            str += input[i];
                            i++;
                        }
                    }
                    
                    if (i >= len) {
                        error = "Unterminated string";
                        error_pos = str_start;
                        return false;
                    }
                    
                    totalStrLen += static_cast<int>(str.size());
                    tokens.push_back({TokenType::String, str, 0, str_start});
                    i++;
                    break;
                }
                case 't':
                    if (i + 3 < len && input.compare(i, 4, "true") == 0) {
                        tokens.push_back({TokenType::True, "", 0, token_start});
                        i += 4;
                    } else {
                        error = "Invalid token";
                        error_pos = i;
                        return false;
                    }
                    break;
                case 'f':
                    if (i + 4 < len && input.compare(i, 5, "false") == 0) {
                        tokens.push_back({TokenType::False, "", 0, token_start});
                        i += 5;
                    } else {
                        error = "Invalid token";
                        error_pos = i;
                        return false;
                    }
                    break;
                case 'n':
                    if (i + 3 < len && input.compare(i, 4, "null") == 0) {
                        tokens.push_back({TokenType::Null, "", 0, token_start});
                        i += 4;
                    } else {
                        error = "Invalid token";
                        error_pos = i;
                        return false;
                    }
                    break;
                case '-':
                case '0': case '1': case '2': case '3': case '4':
                case '5': case '6': case '7': case '8': case '9': {
                    size_t num_start = i;
                    bool has_dot = false;
                    bool has_exp = false;
                    
                    if (input[i] == '-') {
                        i++;
                        if (i >= len) {
                            error = "Invalid number";
                            error_pos = num_start;
                            return false;
                        }
                    }
                    
                    if (input[i] == '0') {
                        i++;
                    } else if (input[i] >= '1' && input[i] <= '9') {
                        while (i < len && std::isdigit(static_cast<unsigned char>(input[i]))) {
                            i++;
                        }
                    } else {
                        error = "Invalid number";
                        error_pos = num_start;
                        return false;
                    }
                    
                    if (i < len && input[i] == '.') {
                        has_dot = true;
                        i++;
                        if (i >= len || !std::isdigit(static_cast<unsigned char>(input[i]))) {
                            error = "Invalid number after decimal point";
                            error_pos = num_start;
                            return false;
                        }
                        while (i < len && std::isdigit(static_cast<unsigned char>(input[i]))) {
                            i++;
                        }
                    }
                    
                    if (i < len && (input[i] == 'e' || input[i] == 'E')) {
                        has_exp = true;
                        i++;
                        if (i < len && (input[i] == '+' || input[i] == '-')) {
                            i++;
                        }
                        if (i >= len || !std::isdigit(static_cast<unsigned char>(input[i]))) {
                            error = "Invalid number exponent";
                            error_pos = num_start;
                            return false;
                        }
                        while (i < len && std::isdigit(static_cast<unsigned char>(input[i]))) {
                            i++;
                        }
                    }
                    
                    std::string num_str = input.substr(num_start, i - num_start);
                    double num = std::strtod(num_str.c_str(), nullptr);
                    tokens.push_back({TokenType::Number, "", num, token_start});
                    break;
                }
                default:
                    error = std::string("Unexpected character: ") + c;
                    error_pos = i;
                    return false;
            }
        }

        return true;
    }

    static bool parseValue(const std::vector<Token>& tokens, size_t& pos, JsonValue& out, std::string& error, size_t& error_pos) {
        if (pos >= tokens.size()) {
            error = "Unexpected end of input";
            error_pos = 0;
            return false;
        }

        const Token& tok = tokens[pos];

        switch (tok.type) {
            case TokenType::Null:
                out = JsonValue();
                pos++;
                return true;
            case TokenType::True:
                out = JsonValue(true);
                pos++;
                return true;
            case TokenType::False:
                out = JsonValue(false);
                pos++;
                return true;
            case TokenType::Number:
                out = JsonValue(tok.num_value);
                pos++;
                return true;
            case TokenType::String:
                out = JsonValue(tok.str_value);
                pos++;
                return true;
            case TokenType::LBracket:
                return parseArray(tokens, pos, out, error, error_pos);
            case TokenType::LCurly:
                return parseObject(tokens, pos, out, error, error_pos);
            default:
                error = "Unexpected token";
                error_pos = tok.pos;
                return false;
        }
    }

    static bool parseArray(const std::vector<Token>& tokens, size_t& pos, JsonValue& out, std::string& error, size_t& error_pos) {
        pos++;
        JsonArray arr;

        if (pos < tokens.size() && tokens[pos].type == TokenType::RBracket) {
            pos++;
            out = JsonValue(arr);
            return true;
        }

        while (true) {
            JsonValue elem;
            if (!parseValue(tokens, pos, elem, error, error_pos)) {
                return false;
            }
            arr.push_back(elem);

            if (pos >= tokens.size()) {
                error = "Unterminated array";
                error_pos = tokens[pos-1].pos;
                return false;
            }

            if (tokens[pos].type == TokenType::RBracket) {
                pos++;
                break;
            }

            if (tokens[pos].type != TokenType::Comma) {
                error = "Expected comma or ]";
                error_pos = tokens[pos].pos;
                return false;
            }
            pos++;
        }

        out = JsonValue(arr);
        return true;
    }

    static bool parseObject(const std::vector<Token>& tokens, size_t& pos, JsonValue& out, std::string& error, size_t& error_pos) {
        pos++;
        JsonObject obj;

        if (pos < tokens.size() && tokens[pos].type == TokenType::RCurly) {
            pos++;
            out = JsonValue(obj);
            return true;
        }

        while (true) {
            if (pos >= tokens.size() || tokens[pos].type != TokenType::String) {
                error = "Expected string key";
                error_pos = pos < tokens.size() ? tokens[pos].pos : 0;
                return false;
            }
            std::string key = tokens[pos].str_value;
            pos++;

            if (pos >= tokens.size() || tokens[pos].type != TokenType::Colon) {
                error = "Expected colon";
                error_pos = pos < tokens.size() ? tokens[pos].pos : 0;
                return false;
            }
            pos++;

            JsonValue val;
            if (!parseValue(tokens, pos, val, error, error_pos)) {
                return false;
            }
            obj[key] = val;

            if (pos >= tokens.size()) {
                error = "Unterminated object";
                error_pos = tokens[pos-1].pos;
                return false;
            }

            if (tokens[pos].type == TokenType::RCurly) {
                pos++;
                break;
            }

            if (tokens[pos].type != TokenType::Comma) {
                error = "Expected comma or }";
                error_pos = tokens[pos].pos;
                return false;
            }
            pos++;
        }

        out = JsonValue(obj);
        return true;
    }
};

}

EMSCRIPTEN_BINDINGS(json_parser) {
    value_object<json::TimingResult>("TimingResult")
        .field("total_time", &json::TimingResult::total_time)
        .field("tokenize_time", &json::TimingResult::tokenize_time)
        .field("parse_time", &json::TimingResult::parse_time)
        .field("build_time", &json::TimingResult::build_time)
        .field("success", &json::TimingResult::success)
        .field("error_message", &json::TimingResult::error_message)
        .field("parsed_string_length", &json::TimingResult::parsed_string_length)
        .field("tokens_memory_bytes", &json::TimingResult::tokens_memory_bytes)
        .field("ast_memory_bytes", &json::TimingResult::ast_memory_bytes)
        .field("total_memory_bytes", &json::TimingResult::total_memory_bytes)
        ;

    function("parseJson", &json::JsonParser::parse);
}
