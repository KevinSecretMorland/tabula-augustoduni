#ifndef TABULA_COMPUTE_H
#define TABULA_COMPUTE_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
void *tabula_job_create(void);
void tabula_job_run(void*,const void*,uint32_t);
int tabula_job_state(void*);
void tabula_job_progress(void*,uint64_t*,uint64_t*);
double tabula_job_metric(void*,uint64_t*);
void tabula_job_cancel(void*);
uint32_t tabula_job_read(void*,uint32_t,void*,uint32_t);
void tabula_job_destroy(void*);
#ifdef __cplusplus
}
#endif
#endif
