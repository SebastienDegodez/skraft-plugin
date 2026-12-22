# Example 02 — POST /eligibilities with JS Dispatcher (Age-Based Routing)

**Pattern:** POST request body contains `driverAge`; JS dispatcher routes to age-specific eligibility response.

---

## OpenAPI Contract

```yaml
# .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.yaml
openapi: 3.1.0
info:
  title: Eligibility Check API
  version: 1.0.0
paths:
  /eligibilities:
    post:
      operationId: checkEligibility
      summary: Run an eligibility check for a driver
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/CheckEligibilityRequest"
      responses:
        "200":
          description: Eligibility check result
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/EligibilityResult"
        "422":
          description: Invalid request
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"

components:
  schemas:
    CheckEligibilityRequest:
      type: object
      required: [driverAge, vehicleType]
      properties:
        driverAge:
          type: integer
          minimum: 14
          maximum: 120
          example: 35
        vehicleType:
          type: string
          enum: [CAR, MOTORCYCLE, TRUCK]
          example: CAR
        postalCode:
          type: string
          pattern: "^[0-9]{5}$"
          example: "75001"
    EligibilityResult:
      type: object
      required: [eligible]
      properties:
        eligible:
          type: boolean
        reason:
          type: string
          nullable: true
        surcharge:
          type: number
          format: double
          nullable: true
          description: Additional premium percentage (0.0 = no surcharge)
        requiresAdditionalReview:
          type: boolean
          default: false
    ErrorResponse:
      type: object
      required: [code, message]
      properties:
        code:
          type: string
        message:
          type: string
```

---

## Microcks Examples

```yaml
# .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.apiexamples.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIExamples
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "POST /eligibilities":
    "Underage driver":
      # Driver under 18 — immediately ineligible
      request:
        body: |
          {
            "driverAge": 16,
            "vehicleType": "CAR",
            "postalCode": "75001"
          }
      response:
        status: "200"
        mediaType: application/json
        body: |
          {
            "eligible": false,
            "reason": "UNDERAGE",
            "surcharge": null,
            "requiresAdditionalReview": false
          }

    "Young driver":
      # Driver 18–25 — eligible with surcharge
      request:
        body: |
          {
            "driverAge": 22,
            "vehicleType": "CAR",
            "postalCode": "75001"
          }
      response:
        status: "200"
        mediaType: application/json
        body: |
          {
            "eligible": true,
            "reason": null,
            "surcharge": 0.25,
            "requiresAdditionalReview": false
          }

    "Adult driver":
      # Driver over 25 — eligible, no surcharge
      request:
        body: |
          {
            "driverAge": 35,
            "vehicleType": "CAR",
            "postalCode": "75001"
          }
      response:
        status: "200"
        mediaType: application/json
        body: |
          {
            "eligible": true,
            "reason": null,
            "surcharge": 0.0,
            "requiresAdditionalReview": false
          }

    "Invalid request — missing vehicleType":
      # Missing required field — 422
      request:
        body: |
          {
            "driverAge": 35
          }
      response:
        status: "422"
        mediaType: application/json
        body: |
          {
            "code": "VALIDATION_ERROR",
            "message": "vehicleType is required"
          }
```

---

## Microcks Metadata (JS Dispatcher)

```yaml
# .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.apimetadata.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIMetadata
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "POST /eligibilities":
    dispatcher: JS
    dispatcherRules: |-
      const body = JSON.parse(mockRequest.getRequestContent() || "{}");
      if (!body.vehicleType) return "Invalid request — missing vehicleType";
      if (body.driverAge < 18) return "Underage driver";
      if (body.driverAge <= 25) return "Young driver";
      return "Adult driver";
```

---

## xUnit Test Illustrating the Routing

```csharp
// MonAssurance.IntegrationTest/Tests/EligibilityCheckDispatcherTests.cs

public class EligibilityCheckDispatcherTests : IAsyncLifetime
{
    private MicrocksContainer _microcks = null!;
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        _microcks = new MicrocksBuilder()
            .WithMainArtifacts("contracts/eligibility-check-api.yaml")
            .WithSecondaryArtifacts(
                "contracts/eligibility-check-api.apiexamples.yaml",
                "contracts/eligibility-check-api.apimetadata.yaml")
            .Build();
        await _microcks.StartAsync();

        Uri mockUrl = _microcks.GetRestMockEndpoint("Eligibility Check API", "1.0.0");
        _client = new HttpClient { BaseAddress = mockUrl };
    }

    public async Task DisposeAsync()
    {
        _client.Dispose();
        await _microcks.DisposeAsync();
    }

    [Theory]
    [InlineData(16, false, "UNDERAGE",  null)]
    [InlineData(22, true,  null,        0.25)]
    [InlineData(35, true,  null,        0.0)]
    public async Task CheckEligibility_routes_by_driverAge(
        int driverAge, bool expectedEligible, string? expectedReason, double? expectedSurcharge)
    {
        // Arrange
        var request = new
        {
            driverAge,
            vehicleType = "CAR",
            postalCode = "75001"
        };

        var content = new StringContent(
            JsonSerializer.Serialize(request),
            Encoding.UTF8,
            "application/json");

        // Act
        var response = await _client.PostAsync("/eligibilities", content);

        // Assert — status code
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        // Assert — body
        var body = await response.Content.ReadAsStringAsync();
        var result = JsonSerializer.Deserialize<EligibilityResultDto>(body,
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true });

        Assert.NotNull(result);
        Assert.Equal(expectedEligible, result.Eligible);
        Assert.Equal(expectedReason, result.Reason);
        Assert.Equal(expectedSurcharge, result.Surcharge);
    }

    [Fact]
    public async Task CheckEligibility_returns_422_when_vehicleType_missing()
    {
        var content = new StringContent(
            """{"driverAge": 35}""",
            Encoding.UTF8,
            "application/json");

        var response = await _client.PostAsync("/eligibilities", content);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }
}

// DTO matching EligibilityResult schema
public record EligibilityResultDto(
    bool Eligible,
    string? Reason,
    double? Surcharge,
    bool RequiresAdditionalReview);
```

---

## Design Notes

- **JS over JSON_BODY here**: the rule reads two fields. On `driverAge` alone, `JSON_BODY` with the `range` operator is enough.
- `dispatcherRules` is the script body, not a function: Microcks wraps it. Its return value must be a string matching an example name **exactly** — including spaces, hyphens, and em-dashes.
- All three age boundary values (16, 22, 35) are tested by the `Theory` to confirm dispatcher correctness.
- The 422 test validates that the mock correctly returns the error example when routing falls to the guard branch.
