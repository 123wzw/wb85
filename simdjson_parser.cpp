#include "simdjson/simdjson.h"
#include <emscripten.h>
#include <emscripten/bind.h>
#include <chrono>
#include <string>

using namespace emscripten;

struct SimdJsonResult {
    bool success;
    std::string error;
    double parse_time;
    double total_time;
};

SimdJsonResult parseJsonSimd(const std::string& input) {
    SimdJsonResult result;
    result.success = false;
    result.error = "";
    
    auto t0 = std::chrono::high_resolution_clock::now();
    
    simdjson::padded_string padded(input);
    
    auto t1 = std::chrono::high_resolution_clock::now();
    
    simdjson::dom::parser parser;
    simdjson::dom::element doc;
    auto err = parser.parse(padded).get(doc);
    
    auto t2 = std::chrono::high_resolution_clock::now();
    
    if (err) {
        result.error = std::string(simdjson::error_message(err));
        result.success = false;
    } else {
        result.success = true;
    }
    
    auto parse_duration = std::chrono::duration_cast<std::chrono::duration<double>>(t2 - t1);
    auto total_duration = std::chrono::duration_cast<std::chrono::duration<double>>(t2 - t0);
    
    result.parse_time = parse_duration.count();
    result.total_time = total_duration.count();
    
    return result;
}

class SimdJsonWrapper {
private:
    simdjson::dom::parser parser;

public:
    SimdJsonWrapper() {}

    std::string allocatePaddedString(const std::string& input) {
        return input;
    }

    void deallocatePaddedString(const std::string& input) {
    }

    SimdJsonResult parse(const std::string& input) {
        return parseJsonSimd(input);
    }
};

EMSCRIPTEN_BINDINGS(simdjson_parser) {
    value_object<SimdJsonResult>("SimdJsonResult")
        .field("success", &SimdJsonResult::success)
        .field("error", &SimdJsonResult::error)
        .field("parse_time", &SimdJsonResult::parse_time)
        .field("total_time", &SimdJsonResult::total_time);

    class_<SimdJsonWrapper>("SimdJsonWrapper")
        .smart_ptr<std::shared_ptr<SimdJsonWrapper>>("SimdJsonWrapper")
        .constructor<>()
        .function("allocatePaddedString", &SimdJsonWrapper::allocatePaddedString)
        .function("deallocatePaddedString", &SimdJsonWrapper::deallocatePaddedString)
        .function("parse", &SimdJsonWrapper::parse);

    function("createSimdJson", optional_override([]() {
        return std::make_shared<SimdJsonWrapper>();
    }));
}
