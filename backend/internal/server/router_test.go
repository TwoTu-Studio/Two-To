package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"go.uber.org/zap"
)

// Exercise the HTTP/JSON boundary consumed by the browser, including error routes.
func TestHTTPContract(t *testing.T) {
	router := NewRouter(zap.NewNop())
	tests := []struct {
		name, method, path string
		status             int
		body               map[string]string
	}{
		{"hello", http.MethodGet, "/api/v1/hello", http.StatusOK, map[string]string{"message": "Hello, World!", "service": "two-to-api"}},
		{"health", http.MethodGet, "/health", http.StatusOK, map[string]string{"status": "ok"}},
		{"unknown route", http.MethodGet, "/api/v1/missing", http.StatusNotFound, map[string]string{"code": "NOT_FOUND", "message": "Route not found"}},
		{"wrong method", http.MethodPost, "/api/v1/hello", http.StatusMethodNotAllowed, map[string]string{"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			router.ServeHTTP(recorder, httptest.NewRequest(tt.method, tt.path, nil))
			if recorder.Code != tt.status {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.status)
			}
			if !strings.HasPrefix(recorder.Header().Get("Content-Type"), "application/json") {
				t.Fatalf("expected JSON content type, got %q", recorder.Header().Get("Content-Type"))
			}
			var body map[string]string
			if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(body, tt.body) {
				t.Fatalf("body = %#v, want %#v", body, tt.body)
			}
		})
	}
}
