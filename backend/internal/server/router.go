package server

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	systemv1 "github.com/zxh3032/Two-To/backend/internal/gen/systemv1"
	"go.uber.org/zap"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

func NewRouter(logger *zap.Logger) *gin.Engine {
	router := gin.New()
	_ = router.SetTrustedProxies(nil)
	router.HandleMethodNotAllowed = true
	router.Use(func(c *gin.Context) {
		start := time.Now()
		c.Next()
		logger.Info("http request",
			zap.String("method", c.Request.Method),
			zap.String("path", c.Request.URL.Path),
			zap.Int("status", c.Writer.Status()),
			zap.Duration("duration", time.Since(start)),
		)
	}, gin.Recovery())
	router.GET("/health", func(c *gin.Context) {
		writeJSON(c, http.StatusOK, &systemv1.HealthResponse{Status: "ok"})
	})
	router.GET("/api/v1/hello", func(c *gin.Context) {
		writeJSON(c, http.StatusOK, &systemv1.HelloResponse{
			Message: "Hello, World!",
			Service: "two-to-api",
		})
	})
	router.NoRoute(func(c *gin.Context) {
		writeJSON(c, http.StatusNotFound, &systemv1.ErrorResponse{Code: "NOT_FOUND", Message: "Route not found"})
	})
	router.NoMethod(func(c *gin.Context) {
		writeJSON(c, http.StatusMethodNotAllowed, &systemv1.ErrorResponse{Code: "METHOD_NOT_ALLOWED", Message: "Method not allowed"})
	})
	return router
}

func writeJSON(c *gin.Context, status int, message proto.Message) {
	data, err := protojson.Marshal(message)
	if err != nil {
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"code": "INTERNAL_ERROR", "message": "Unable to encode response"})
		return
	}
	c.Data(status, "application/json; charset=utf-8", data)
}
