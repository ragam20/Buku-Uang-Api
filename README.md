

### Background Job Processing Flow

[Jobs](./src/jobs/)

```mermaid
flowchart TD
    A["Scheduler<br/>Determines job execution time"]
    B["Queue<br/>Stores pending jobs"]
    C["Worker<br/>Consumes and executes jobs"]
    D["Service<br/>Executes business logic"]

    A --> B
    B --> C
    C --> D
```
